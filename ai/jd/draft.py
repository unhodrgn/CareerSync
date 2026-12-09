"""JD draft for a company's draft job: LLM text when configured, a template otherwise (docs/DECISIONS.md D24).

The draft is never saved here; the company edits it. The LLM returns fixed parts (intro, 주요 업무, 자격 요건,
우대 사항) and the description is assembled in code. Every sentence — LLM or template — is screened: pay or money
amounts, URLs, email addresses and phone numbers drop the sentence, and so does any hit of the criteria blocklist
(data/blocklist.yaml). Dropped sentences are returned with the reason. An LLM error, or no 자격 요건 left after
screening, falls back to the template. Only company data goes in; no seeker data, so no PII.
"""
import logging
import re
from dataclasses import dataclass, field

from pydantic import BaseModel, Field

from ai.embedding.skills import SkillDictionary
from ai.guardrails.blocklist import Blocklist
from ai.guardrails.criteria import check_criterion
from ai.guardrails.cv_clean import escape_tags
from ai.llm import telemetry
from ai.llm.client import LLMClient, LLMError
from ai.lang import DEFAULT_LANGUAGE, say, written_in
from ai.parsing.extract import prompt

log = logging.getLogger(__name__)

MAX_ITEMS = 8
MAX_ITEM_CHARS = 200
MAX_INTRO_CHARS = 500
MAX_DESCRIPTION_CHARS = 10000

EMPLOYMENT_LABELS = {
    "full_time": {"en": "Full-time", "ko": "정규직", "vi": "Toàn thời gian"},
    "contract": {"en": "Contract", "ko": "계약직", "vi": "Hợp đồng"},
    "intern": {"en": "Internship", "ko": "인턴", "vi": "Thực tập"},
}
# Section headings of the description; analyze_jd reads each language's (ai/parsing/extract.py _JD_HEADINGS)
SECTION_KEYS = ("responsibilities", "requirements", "preferred")
SECTION_TITLES = {
    "responsibilities": {"en": "Responsibilities", "ko": "주요 업무", "vi": "Mô tả công việc"},
    "requirements": {"en": "Qualifications", "ko": "자격 요건", "vi": "Yêu cầu"},
    "preferred": {"en": "Preferred Qualifications", "ko": "우대 사항", "vi": "Ưu tiên"},
}

# Pay words and amounts ("4,000만 원", "5천만원", "$120,000"); "5억 건" (a count) and "3원칙" are not amounts
_MONEY = re.compile(
    r"연봉|급여|월급|시급|일급|임금|성과급|인센티브|스톡\s*옵션"
    r"|\b(?:salary|salaries|compensation|wage|wages|bonus|bonuses|equity|stock\s*options?|signing\s+bonus|hourly\s+rate|annual\s+pay|remuneration)\b"
    r"|\d[\d,.]*\s*(?:만|천|백만|억)?\s*원(?!칙|활|리|인|격|본|래)|₩|\b(?:KRW|USD)\b|\$\s*\d",
    re.IGNORECASE,
)
# A scheme or www, or a domain followed by a path ("Node.js", "Socket.io" stay), as in ai/career/roadmap.py
_URL = re.compile(r"(?:https?://|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|io|dev|net|kr)/\S*", re.IGNORECASE)
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_PHONE = re.compile(r"(?<!\d)0\d{1,2}[-.\s)]?\d{3,4}[-.\s]?\d{4}(?!\d)")

# Sentence ends followed by space, or line breaks
_SENTENCE_BREAK = re.compile(r"(?<=[.!?。])\s+|\n+")

TEXTS = {
    "reason_money": {
        "en": "Salary and compensation details are not written by AI. Enter them directly if needed.",
        "ko": "급여와 보상 정보는 AI가 작성하지 않습니다. 필요하면 직접 입력해 주세요.",
        "vi": "AI không viết thông tin lương và đãi ngộ. Hãy tự nhập nếu cần.",
    },
    "reason_contact": {
        "en": "Links, email addresses, and phone numbers are not allowed.",
        "ko": "링크, 이메일 주소, 전화번호는 넣을 수 없습니다.",
        "vi": "Không được chứa đường link, địa chỉ email hoặc số điện thoại.",
    },
    "reason_length": {"en": "Exceeds {limit} characters.", "ko": "{limit}자를 넘습니다.", "vi": "Vượt quá {limit} ký tự."},
    "intro_company": {
        "en": "{company} is looking for a {title}{employment}.",
        "ko": "{company}에서 {title}{employment}을(를) 찾고 있습니다.",
        "vi": "{company} đang tìm kiếm {title}{employment}.",
    },
    "intro_we": {
        "en": "We are looking for a {title}{employment}.",
        "ko": "{title}{employment}을(를) 찾고 있습니다.",
        "vi": "Chúng tôi đang tìm kiếm {title}{employment}.",
    },
    "project": {"en": "Develop and operate {name}{techs}", "ko": "{name} 개발 및 운영{techs}", "vi": "Phát triển và vận hành {name}{techs}"},
    "role_features": {
        "en": "Design, build, and maintain features for the {title} role",
        "ko": "{title} 직무 관련 기능 설계, 개발 및 유지보수",
        "vi": "Thiết kế, xây dựng và bảo trì các tính năng cho vị trí {title}",
    },
    "collaborate": {
        "en": "Collaborate with the team through code reviews and documentation",
        "ko": "코드 리뷰와 문서화를 통한 팀 협업",
        "vi": "Phối hợp với nhóm qua review code và viết tài liệu",
    },
    "years": {"en": "{years}+ years of relevant experience", "ko": "관련 경력 {years}년 이상", "vi": "Từ {years} năm kinh nghiệm liên quan"},
    "entry_level": {"en": "Open to entry-level applicants", "ko": "신입 지원 가능", "vi": "Chấp nhận ứng viên chưa có kinh nghiệm"},
    "skill": {
        "en": "Hands-on or project experience with {skill}",
        "ko": "{skill} 실무 또는 프로젝트 경험",
        "vi": "Có kinh nghiệm thực tế hoặc dự án với {skill}",
    },
    "role_knowledge": {
        "en": "Knowledge and experience relevant to the {title} role",
        "ko": "{title} 직무 관련 지식과 경험",
        "vi": "Có kiến thức và kinh nghiệm liên quan đến vị trí {title}",
    },
    "communication": {
        "en": "Strong communication and collaboration skills",
        "ko": "원활한 커뮤니케이션 및 협업 능력",
        "vi": "Kỹ năng giao tiếp và làm việc nhóm tốt",
    },
    "tech": {"en": "Experience using {tech}", "ko": "{tech} 사용 경험", "vi": "Có kinh nghiệm sử dụng {tech}"},
    "problem_solving": {
        "en": "Ability to identify and solve problems independently",
        "ko": "스스로 문제를 찾아 해결하는 능력",
        "vi": "Khả năng tự phát hiện và giải quyết vấn đề",
    },
    "talent_profile": {
        "en": "Alignment with our ideal candidate profile: {profile}",
        "ko": "회사의 인재상에 부합하는 분: {profile}",
        "vi": "Phù hợp với hình mẫu ứng viên của công ty: {profile}",
    },
}


# The default-language reasons, as the callers that check a reason compare them
REASON_MONEY = say(TEXTS["reason_money"], DEFAULT_LANGUAGE)
REASON_CONTACT = say(TEXTS["reason_contact"], DEFAULT_LANGUAGE)
REASON_LENGTH = say(TEXTS["reason_length"], DEFAULT_LANGUAGE, limit=MAX_ITEM_CHARS)


@dataclass(frozen=True)
class ProjectInfo:
    name: str
    description: str = ""
    techs: tuple[str, ...] = ()


@dataclass(frozen=True)
class DraftInput:
    title: str
    employment_type: str = "full_time"
    min_experience_years: int | None = None
    keywords: tuple[str, ...] = ()
    notes: str = ""
    company_name: str = ""
    company_intro: str = ""
    talent_profile: str = ""
    projects: tuple[ProjectInfo, ...] = ()


@dataclass(frozen=True)
class Dropped:
    text: str
    reason: str


@dataclass
class JdDraft:
    intro: str
    responsibilities: list[str]
    requirements: list[str]
    preferred: list[str]
    dropped: list[Dropped] = field(default_factory=list)
    language: str = DEFAULT_LANGUAGE  # of the template text, the reasons and the section headings (D119)

    @property
    def description(self) -> str:
        """The JD text, sections in the order `analyze_jd` reads them (자격 요건 before 우대 사항)."""
        parts = [self.intro] if self.intro else []
        for key in SECTION_KEYS:
            if items := getattr(self, key):
                parts.append(say(SECTION_TITLES[key], self.language) + "\n" + "\n".join(f"- {i}" for i in items))
        return "\n\n".join(parts)[:MAX_DESCRIPTION_CHARS]


class JdDraftLlmOut(BaseModel):
    intro: str = ""
    responsibilities: list[str] = Field(default_factory=list)
    requirements: list[str] = Field(default_factory=list)
    preferred: list[str] = Field(default_factory=list)


def _norm(text: str) -> str:
    return " ".join(text.split()).lstrip("-•·*▪ ").strip()


def drop_reason(text: str, blocklist: Blocklist, language: str = DEFAULT_LANGUAGE) -> str | None:
    """Why a sentence may not be in the draft, or None when it may."""
    if _MONEY.search(text):
        return say(TEXTS["reason_money"], language)
    if _URL.search(text) or _EMAIL.search(text) or _PHONE.search(text):
        return say(TEXTS["reason_contact"], language)
    result = check_criterion(text, "", blocklist)
    if not result.allowed:
        hit = result.hits[0]
        return f"{hit.reason} ({hit.law_ref})"
    return None


def screen(draft: JdDraft, blocklist: Blocklist) -> JdDraft:
    """Normalize, de-duplicate and cap the items; drop sentences that fail `drop_reason`."""
    dropped: list[Dropped] = []
    seen: set[str] = set()

    def keep(text: str, limit: int) -> bool:
        if len(text) > limit:
            dropped.append(Dropped(text, say(TEXTS["reason_length"], draft.language, limit=limit)))
            return False
        if reason := drop_reason(text, blocklist, draft.language):
            dropped.append(Dropped(text, reason))
            return False
        return True

    # The intro is screened per sentence (and per line), so one bad sentence does not drop the whole intro
    sentences = [s for s in (_norm(x) for x in _SENTENCE_BREAK.split(draft.intro)) if s]
    intro = " ".join(s for s in sentences if keep(s, MAX_INTRO_CHARS))
    lists = {}
    for key in SECTION_KEYS:
        items = []
        for raw in getattr(draft, key):
            text = _norm(raw)
            if not text or text.lower() in seen:
                continue
            seen.add(text.lower())
            if keep(text, MAX_ITEM_CHARS) and len(items) < MAX_ITEMS:
                items.append(text)
        lists[key] = items
    return JdDraft(intro=intro, dropped=[*draft.dropped, *dropped], language=draft.language, **lists)


# ── Template (AI_MODE=rules, or fallback) ──


def _skills(inp: DraftInput, skills: SkillDictionary) -> tuple[list[str], list[str]]:
    """Keywords (canonical names where known) and project technologies not among them."""
    wanted = skills.normalize_list(list(inp.keywords))
    techs = skills.normalize_list([t for p in inp.projects for t in p.techs])
    lower = {w.lower() for w in wanted}
    return wanted, [t for t in techs if t.lower() not in lower]


def draft_rules(inp: DraftInput, skills: SkillDictionary, language: str = DEFAULT_LANGUAGE) -> JdDraft:
    wanted, extra_techs = _skills(inp, skills)
    label = EMPLOYMENT_LABELS.get(inp.employment_type)
    employment = f" ({say(label, language)})" if label else ""
    if inp.company_name:
        intro = say(TEXTS["intro_company"], language, company=inp.company_name, title=inp.title, employment=employment)
    else:
        intro = say(TEXTS["intro_we"], language, title=inp.title, employment=employment)
    if inp.notes.strip():
        # The company's memo is its own sentence: if it is dropped, the intro sentence stays
        intro += "\n" + _norm(inp.notes)

    responsibilities = []
    for p in inp.projects[:3]:
        techs = ", ".join(skills.normalize_list(list(p.techs))[:5])
        responsibilities.append(say(TEXTS["project"], language, name=p.name, techs=f" ({techs})" if techs else ""))
    responsibilities.append(say(TEXTS["role_features"], language, title=inp.title))
    responsibilities.append(say(TEXTS["collaborate"], language))

    years = inp.min_experience_years
    requirements = [say(TEXTS["years"], language, years=years) if years else say(TEXTS["entry_level"], language)]
    requirements += [say(TEXTS["skill"], language, skill=s) for s in wanted[:5]]
    if not wanted:
        requirements.append(say(TEXTS["role_knowledge"], language, title=inp.title))
    requirements.append(say(TEXTS["communication"], language))

    preferred = [say(TEXTS["tech"], language, tech=t) for t in extra_techs[:4]]
    preferred.append(say(TEXTS["problem_solving"], language))
    if inp.talent_profile.strip() and len(inp.talent_profile) <= 150:
        preferred.append(say(TEXTS["talent_profile"], language, profile=_norm(inp.talent_profile)))
    return JdDraft(
        intro=intro, responsibilities=responsibilities, requirements=requirements, preferred=preferred, language=language
    )


# ── LLM ──


def _llm_input(inp: DraftInput) -> str:
    years = "" if inp.min_experience_years is None else str(inp.min_experience_years)
    projects = "\n".join(
        f"- {escape_tags(p.name)}: {escape_tags(p.description)} (tech: {', '.join(escape_tags(t) for t in p.techs)})"
        for p in inp.projects
    )
    return (
        f"<job>\ntitle: {escape_tags(inp.title)}\nemployment_type: {say(EMPLOYMENT_LABELS[inp.employment_type], "en") if inp.employment_type in EMPLOYMENT_LABELS else escape_tags(inp.employment_type)}\n"
        f"min_experience_years: {years}\n</job>\n"
        f"<keywords>\n{', '.join(escape_tags(k) for k in inp.keywords)}\n</keywords>\n"
        f"<notes>\n{escape_tags(inp.notes)}\n</notes>\n"
        f"<company>\nname: {escape_tags(inp.company_name)}\nintro: {escape_tags(inp.company_intro)}\nideal_candidate: {escape_tags(inp.talent_profile)}\n</company>\n"
        f"<projects>\n{projects}\n</projects>"
    )


def _to_draft(out: JdDraftLlmOut, language: str = DEFAULT_LANGUAGE) -> JdDraft:
    return JdDraft(
        intro=out.intro, responsibilities=out.responsibilities, requirements=out.requirements, preferred=out.preferred,
        language=language,
    )


def draft_llm(inp: DraftInput, llm: LLMClient, language: str = DEFAULT_LANGUAGE) -> JdDraft:
    out = llm.complete_json(prompt("jd_draft.md", language), _llm_input(inp), JdDraftLlmOut, max_tokens=3000)
    if not written_in([out.intro, *out.responsibilities, *out.requirements, *out.preferred], language):
        raise LLMError("wrong_language")
    return _to_draft(out, language)


def make_draft(
    inp: DraftInput, skills: SkillDictionary, blocklist: Blocklist, llm: LLMClient | None, language: str = DEFAULT_LANGUAGE
) -> tuple[JdDraft, str]:
    """The screened draft and its method (`llm:<model>` or `rules`)."""
    if llm is not None:
        try:
            draft = screen(draft_llm(inp, llm, language), blocklist)
            if draft.requirements:
                return draft, f"llm:{llm.model}"
            log.warning("JD draft by LLM has no requirements left after screening, using the template")
            telemetry.fallback("jd_draft", "unusable_output")
        except LLMError as e:
            log.warning("JD draft by LLM failed, using the template: %s", type(e).__name__)
            telemetry.fallback("jd_draft", "llm_error")
    return screen(draft_rules(inp, skills, language), blocklist), "rules"



"""One scorer per criterion category. Each returns a CriterionResult with evidence from the CV.

Rule scorers (skill, experience, certificate, education) are deterministic: the same CV and
criterion always give the same score. Only project and other criteria use the LLM rubric. Without an
LLM (AI_MODE=rules, D28): project criteria are scored from the entries of the 프로젝트 section, other
criteria by keyword + similarity retrieval, with a neutral score when retrieval finds nothing to judge.
In AI_MODE=llm an LLM failure still falls back to retrieval. Skill criteria naming no skill of the
dictionary are looked up in the CV text by name (0 when absent), in both modes.

Seekers can edit the structured profile, but not the masked CV text. Rule scorers therefore give
points only for what is found in `candidate.text`; the profile only says what to look for, and
evidence is always a line of the text (PROJECT_DOCUMENTATION.md issue 3).
"""
import logging
import re
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel, Field

from ai.embedding.model import Embedder
from ai.embedding.skills import SkillDictionary
from ai.guardrails.cv_clean import CleanCv, clean_cv, escape_tags, unescape_quote
from ai.guardrails.evidence import verify_quotes
from ai.llm import telemetry
from ai.llm.client import LLMClient, LLMError
from ai.lang import DEFAULT_LANGUAGE, duration, say
from ai.parsing.extract import _RANGE, line_in_text, prompt, stated_experience, verified_experience
from ai.parsing.sections import Chunk, split_sections
from ai.scoring.retrieval import best_lines, cv_chunks, keywords, retrieve
from ai.scoring.types import Candidate, Criterion, CriterionResult, JobContext, nearest_level

log = logging.getLogger(__name__)

# The reasons the company reads next to each score, in the job's language (D119). A key ending in `_one` is the
# singular of the key without it.
TEXTS = {
    "no_evidence": {"en": "No evidence found", "ko": "근거를 찾지 못함", "vi": "Không tìm thấy bằng chứng"},
    "rules_neutral": {
        "en": "Cannot be evaluated by rules alone",
        "ko": "규칙만으로는 평가할 수 없음",
        "vi": "Không thể đánh giá chỉ bằng quy tắc",
    },
    "unlisted_missing": {"en": "Not confirmed in CV", "ko": "CV에서 확인되지 않음", "vi": "Không xác nhận được trong CV"},
    "skill_listed": {"en": "{skill} listed", "ko": "{skill} 기재", "vi": "Có ghi {skill}"},
    "skill_used": {
        "en": ", used in {count} experience/project entries",
        "ko": ", 경력/프로젝트 {count}건에서 사용",
        "vi": ", được dùng trong {count} mục kinh nghiệm/dự án",
    },
    "skill_used_one": {
        "en": ", used in 1 experience/project entry",
        "ko": ", 경력/프로젝트 1건에서 사용",
        "vi": ", được dùng trong 1 mục kinh nghiệm/dự án",
    },
    "skill_related": {
        "en": "No direct {skill} experience, but related skill {related} found",
        "ko": "{skill} 직접 경험은 없지만 관련 기술 {related} 확인",
        "vi": "Chưa có kinh nghiệm trực tiếp với {skill}, nhưng có kỹ năng liên quan {related}",
    },
    "skill_missing": {"en": "{skill} not confirmed", "ko": "{skill} 확인되지 않음", "vi": "Không xác nhận được {skill}"},
    "experience_entry": {
        "en": "No experience requirement (entry-level)",
        "ko": "경력 요건 없음(신입 가능)",
        "vi": "Không yêu cầu kinh nghiệm (chấp nhận người mới)",
    },
    "experience_entry_verified": {"en": ", ~{span} verified", "ko": ", 약 {span} 확인", "vi": ", xác nhận khoảng {span}"},
    "experience_stated": {
        "en": "Stated experience {stated} (required {required}); employment periods not verified",
        "ko": "기재된 경력 {stated}(요구 {required}), 재직 기간은 확인되지 않음",
        "vi": "Kinh nghiệm tự khai {stated} (yêu cầu {required}); chưa xác minh được thời gian làm việc",
    },
    "zero_years": {"en": "0 years", "ko": "0년", "vi": "0 năm"},
    "experience_none": {
        "en": "No verified experience found",
        "ko": "확인된 경력 없음",
        "vi": "Không tìm thấy kinh nghiệm đã xác minh",
    },
    "experience_verified": {
        "en": "~{span} verified experience (required {required})",
        "ko": "확인된 경력 약 {span}(요구 {required})",
        "vi": "Kinh nghiệm đã xác minh khoảng {span} (yêu cầu {required})",
    },
    "certificate_verified": {"en": "{name} verified", "ko": "{name} 확인", "vi": "Đã xác nhận {name}"},
    "certificate_missing": {"en": "{name} not confirmed", "ko": "{name} 확인되지 않음", "vi": "Không xác nhận được {name}"},
    "certificates_verified": {
        "en": "{count} certificates verified: {names}",
        "ko": "자격증 {count}개 확인: {names}",
        "vi": "Đã xác nhận {count} chứng chỉ: {names}",
    },
    "certificates_verified_one": {
        "en": "1 certificate verified: {names}",
        "ko": "자격증 1개 확인: {names}",
        "vi": "Đã xác nhận 1 chứng chỉ: {names}",
    },
    "certificates_none": {"en": "No certificates verified", "ko": "확인된 자격증 없음", "vi": "Không xác nhận được chứng chỉ nào"},
    "education_neutral": {
        "en": "No major specified: criterion names no major, neutral score applied",
        "ko": "전공 미지정: 기준에 전공이 없어 중립 점수 적용",
        "vi": "Không chỉ định chuyên ngành: tiêu chí không nêu chuyên ngành, áp dụng điểm trung lập",
    },
    "education_none": {
        "en": "No education major verified in CV",
        "ko": "CV에서 전공을 확인하지 못함",
        "vi": "Không xác minh được chuyên ngành trong CV",
    },
    "education_match": {"en": "Matches required major: {major}", "ko": "요구 전공과 일치: {major}", "vi": "Khớp chuyên ngành yêu cầu: {major}"},
    "education_stem": {"en": "STEM major: {major}", "ko": "이공계 전공: {major}", "vi": "Chuyên ngành STEM: {major}"},
    "education_different": {
        "en": "Different major from requirement: {major}",
        "ko": "요구 전공과 다른 전공: {major}",
        "vi": "Chuyên ngành khác với yêu cầu: {major}",
    },
    "llm_none": {"en": "No relevant content", "ko": "관련 내용 없음", "vi": "Không có nội dung liên quan"},
    "retrieval_none": {"en": "No relevant content found", "ko": "관련 내용을 찾지 못함", "vi": "Không tìm thấy nội dung liên quan"},
    "retrieval_found": {
        "en": "Relevant content found (keyword/similarity estimate): {line}",
        "ko": "관련 내용 발견(키워드/유사도 추정): {line}",
        "vi": "Tìm thấy nội dung liên quan (ước tính theo từ khóa/độ tương đồng): {line}",
    },
    "unlisted_found": {"en": "Found '{name}' in CV: {line}", "ko": "CV에서 '{name}' 확인: {line}", "vi": "Tìm thấy '{name}' trong CV: {line}"},
    "project_none": {
        "en": "No project entries found in CV",
        "ko": "CV에서 프로젝트 항목을 찾지 못함",
        "vi": "Không tìm thấy mục dự án nào trong CV",
    },
    "project_listed": {
        "en": "{count} project entries found (no job-related tech or keywords confirmed)",
        "ko": "프로젝트 {count}건 확인(직무 관련 기술이나 키워드는 확인되지 않음)",
        "vi": "Tìm thấy {count} mục dự án (chưa xác nhận công nghệ hay từ khóa liên quan đến công việc)",
    },
    "project_listed_one": {
        "en": "1 project entry found (no job-related tech or keywords confirmed)",
        "ko": "프로젝트 1건 확인(직무 관련 기술이나 키워드는 확인되지 않음)",
        "vi": "Tìm thấy 1 mục dự án (chưa xác nhận công nghệ hay từ khóa liên quan đến công việc)",
    },
    "project_relevant": {
        "en": "{count} job-related project entries confirmed ({total} total)",
        "ko": "직무 관련 프로젝트 {count}건 확인(전체 {total}건)",
        "vi": "Xác nhận {count} mục dự án liên quan đến công việc (tổng {total})",
    },
    "project_relevant_one": {
        "en": "1 job-related project entry confirmed ({total} total)",
        "ko": "직무 관련 프로젝트 1건 확인(전체 {total}건)",
        "vi": "Xác nhận 1 mục dự án liên quan đến công việc (tổng {total})",
    },
}


def _say(key: str, language: str, count: int | None = None, **values: object) -> str:
    """TEXTS[key] (its `_one` form when count is 1), filled; `count` is also a value of the template."""
    if count is not None:
        values["count"] = count
        if count == 1:
            key = f"{key}_one"
    return say(TEXTS[key], language, **values)


NO_EVIDENCE = _say("no_evidence", DEFAULT_LANGUAGE)

# Skill scoring
SKILL_LISTED = 70  # the skill is on the CV
SKILL_USE_BONUS = 10  # per experience or project that uses it
# A missing skill whose `related` group in data/skills.yaml has a skill on the CV (D27); no embedding similarity
RELATED_SCORE = 50
# Certificates that say nothing about job skills
_LANGUAGE_CERTS = {"TOEIC", "OPIc"}
# Education: only majors the criterion names count as related; 이공계/STEM criteria use this list
_STEM_MAJOR = (
    "공학", "수학", "물리", "화학", "과학", "컴퓨터", "소프트웨어", "전산", "통계", "생명", "생물",
    "engineering", "science", "math", "statistics", "physics", "chemistry", "biology", "computing", "informatics",
)
_STEM_WORDS = ("이공계", "이공", "stem")
# Education criteria saved before a major was required ("관련 전공"): same score for everyone
EDUCATION_NEUTRAL_SCORE = 50
# AI_MODE=rules (D27): project entries of the CV text; same neutral score when a free-text criterion cannot be judged
PROJECT_LISTED, PROJECT_RELEVANT, PROJECT_RELEVANT_MANY = 25, 50, 75
RULES_NEUTRAL_SCORE = 50
RULES_NEUTRAL_REASON = _say("rules_neutral", DEFAULT_LANGUAGE)
# Skill criteria naming no skill of the dictionary (D28): found on the CV → at least this; not found → 0
UNLISTED_SKILL_FOUND = 50
UNLISTED_SKILL_MISSING = _say("unlisted_missing", DEFAULT_LANGUAGE)
_MAJOR_SUFFIXES = ("공학", "학과", "학부", "전공", "학")
_NOT_MAJORS = {"관련", "유관", "해당", "동등", "전공", "학과", "학부", "대학", "입학", "재학", "휴학", "이공계", "이공"}
_EN_NON_MAJORS = frozenset({
    "related", "relevant", "equivalent", "similar", "any", "other", "preferred", "required",
    "must", "have", "with", "from", "an", "a", "the", "or", "and", "of", "in", "for", "to", "at",
    "major", "majors", "degree", "degrees", "field", "fields", "discipline", "disciplines",
    "bachelor", "bachelors", "master", "masters", "doctorate", "phd", "associate",
    "graduate", "graduated", "diploma", "year", "years", "university", "college", "school",
    "education", "academic", "background", "stem",
})
_EN_MAJOR_HEADS = (
    "engineering", "science", "sciences", "mathematics", "math", "statistics",
    "physics", "chemistry", "biology", "economics", "administration", "management",
    "finance", "accounting", "design", "architecture", "analytics", "informatics",
    "computing", "security",
)


@dataclass
class ScoringContext:
    job: JobContext
    skills: SkillDictionary
    embedder: Embedder
    llm: LLMClient | None
    today: str  # YYYY-MM, for ongoing roles
    language: str = DEFAULT_LANGUAGE  # of the reasons (D119): the job's
    _chunks: list[Chunk] | None = None
    _chunk_vectors: list[list[float]] | None = None
    _clean_cv: CleanCv | None = None
    _clean_chunks: list[Chunk] | None = None
    _clean_chunk_vectors: list[list[float]] | None = None
    _vectors_by_text: dict[str, list[float]] = field(default_factory=dict)

    def _embed_chunks(self, items: list[Chunk]) -> list[list[float]]:
        if not items:
            return []
        missing = [t for t in dict.fromkeys(c.text for c in items) if t not in self._vectors_by_text]
        if missing:
            vecs = self.embedder.embed(missing, kind="passage")
            for text, vec in zip(missing, vecs, strict=True):
                self._vectors_by_text[text] = vec
        return [self._vectors_by_text[c.text] for c in items]

    def chunks(self, candidate: Candidate) -> list[Chunk]:
        if self._chunks is None:
            self._chunks = cv_chunks(candidate.text)
        return self._chunks

    def chunk_vectors(self, candidate: Candidate) -> list[list[float]]:
        if self._chunk_vectors is None:
            self._chunk_vectors = self._embed_chunks(self.chunks(candidate))
        return self._chunk_vectors

    def cleaned_cv(self, candidate: Candidate) -> CleanCv:
        if self._clean_cv is None:
            self._clean_cv = clean_cv(candidate.text)
        return self._clean_cv

    def clean_chunks(self, candidate: Candidate) -> list[Chunk]:
        if self._clean_chunks is None:
            cleaned = self.cleaned_cv(candidate)
            self._clean_chunks = cv_chunks(cleaned.text) if cleaned else []
        return self._clean_chunks

    def clean_chunk_vectors(self, candidate: Candidate) -> list[list[float]]:
        if self._clean_chunk_vectors is None:
            self._clean_chunk_vectors = self._embed_chunks(self.clean_chunks(candidate))
        return self._clean_chunk_vectors


def _result(
    c: Criterion,
    score: float,
    reason: str,
    evidence: list[str],
    method: str,
    evidence_required: bool = True,
    language: str = DEFAULT_LANGUAGE,
) -> CriterionResult:
    s = max(0, min(100, round(score)))
    if s > 0 and not evidence and evidence_required:
        # Every non-zero score carries evidence (explainability target)
        s, reason = 0, _say("no_evidence", language)
    return CriterionResult(c.id, s, nearest_level(s), reason, tuple(evidence[:3]), method)


# ── skill ──


def _entries(text: str, keys: tuple[str, ...] = ("experience", "project")) -> list[list[str]]:
    """Entries of the 경력 and 프로젝트 sections of the CV text (or of `keys`): a line with a period
    (YYYY.MM ~ …) starts a new entry; a section without periods is one entry."""
    entries = []
    for s in split_sections(text):
        if s.key not in keys:
            continue
        cur: list[str] = []
        for line in (raw.strip() for raw in s.text.splitlines()):
            if not line:
                continue
            if cur and _RANGE.search(line):
                entries.append(cur)
                cur = []
            cur.append(line)
        if cur:
            entries.append(cur)
    return entries


def _skill_uses(skill: str, text: str, skills: SkillDictionary) -> list[str]:
    """Headings of CV experience and project entries that mention the skill."""
    return [entry[0] for entry in _entries(text) if skills.lines_mentioning(skill, "\n".join(entry))]


def _direct_skill_score(skill: str, uses: list[str], language: str = DEFAULT_LANGUAGE) -> tuple[int, str]:
    used = _say("skill_used", language, count=len(uses)) if uses else ""
    return min(100, SKILL_LISTED + SKILL_USE_BONUS * len(uses)), _say("skill_listed", language, skill=skill) + used


@dataclass(frozen=True)
class SkillTraceItem:
    skill: str
    score: int
    entries: tuple[str, ...] = ()
    match: str = "direct"
    related_skill: str | None = None


@dataclass(frozen=True)
class DirectSkillTrace:
    skills: tuple[SkillTraceItem, ...]
    base: int = SKILL_LISTED
    bonus: int = SKILL_USE_BONUS
    cap: int = 100


def _score_named_skills(
    criterion: Criterion, wanted: list[str], text: str, dictionary: SkillDictionary, language: str = DEFAULT_LANGUAGE
) -> tuple[CriterionResult, DirectSkillTrace]:
    have = set(dictionary.find_in_text(text))
    traces, reasons, evidence = [], [], []
    for skill in wanted:
        lines = dictionary.lines_mentioning(skill, text)
        if lines:
            uses = _skill_uses(skill, text, dictionary)
            score, reason = _direct_skill_score(skill, uses, language)
            traces.append(SkillTraceItem(skill, score, tuple(uses)))
            reasons.append(reason)
            evidence.extend(lines[:2])
            continue
        related = [name for name in dictionary.related_to(skill) if name in have]
        if related:
            name = related[0]
            traces.append(SkillTraceItem(skill, RELATED_SCORE, match="related", related_skill=name))
            reasons.append(_say("skill_related", language, skill=skill, related=name))
            evidence.extend(dictionary.lines_mentioning(name, text)[:1])
        else:
            traces.append(SkillTraceItem(skill, 0, match="missing"))
            reasons.append(_say("skill_missing", language, skill=skill))
    score = sum(item.score for item in traces) / len(traces)
    result = _result(criterion, score, "; ".join(reasons), list(dict.fromkeys(evidence)), "rule:skill", language=language)
    return result, DirectSkillTrace(tuple(traces))


def verified_direct_skill_trace(
    criterion: Criterion, text: str, skills: SkillDictionary, stored: CriterionResult, language: str = DEFAULT_LANGUAGE
) -> DirectSkillTrace | None:
    """Expose replayed named-skill inputs only when they reproduce the persisted result, reasons included: `language` must
    be the one the result was scored in (the job's, fixed once published)."""
    wanted = skills.find_in_text(f"{criterion.name}\n{criterion.description}")
    if stored.method != "rule:skill" or criterion.category != "skill" or not wanted:
        return None
    replayed, trace = _score_named_skills(criterion, wanted, text, skills, language)
    if replayed != stored or any(quote not in text for quote in stored.evidence):
        return None
    return trace


def score_skill(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    wanted = ctx.skills.find_in_text(f"{c.name}\n{c.description}")
    if not wanted:
        return score_unlisted_skill(c, candidate, ctx)
    # Read the masked CV text rather than seeker-edited profile fields.
    result, _ = _score_named_skills(c, wanted, candidate.text, ctx.skills, ctx.language)
    return result


# ── experience ──

# "3년", "10년차", "3~5년" (lower bound), "5+ years", "1년 6개월"; not a year like "2020년"
_YEARS = re.compile(
    r"(?<!\d)(\d{1,2})\s*(?:[~\-–]\s*\d{1,2}\s*)?\+?\s*(?:년|years?)(?:\s*(\d{1,2})\s*(?:개월|months?))?", re.IGNORECASE
)
_MONTHS = re.compile(r"(?<!\d)(\d{1,2})\s*(?:개월|months?)", re.IGNORECASE)


def required_years(text: str) -> float | None:
    """Years of experience a criterion asks for: months count as fractions, 신입/entry-level is 0, None if not stated."""
    if m := _YEARS.search(text):
        return int(m.group(1)) + int(m.group(2) or 0) / 12
    if m := _MONTHS.search(text):
        return int(m.group(1)) / 12
    low = text.lower()
    if "신입" in text or re.search(r"\b(?:entry[\s\-]?level|no experience|new grad(?:uate)?)\b", low):
        return 0
    return None


def score_experience(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    """Employment periods in the CV text first (`verified_experience`); only when the text has none, the total
    the CV states (`stated_experience`, method rule:experience-stated). Same formula for both."""
    required = required_years(f"{c.name} {c.description}")
    if required is None:
        # The job's min_experience_years; NULL means entry-level eligible (0 years)
        required = ctx.job.min_experience_years or 0
    # Periods read from the CV text, not the seeker-edited dates
    months, evidence = verified_experience(candidate.text, candidate.profile.experiences, ctx.today)
    if required == 0:
        # No experience required (entry-level): everyone meets it, so no CV evidence is needed
        lang = ctx.language
        reason = _say("experience_entry", lang) + (_say("experience_entry_verified", lang, span=duration(months, lang)) if months else "")
        return _result(c, 100, reason, evidence, "rule:experience", evidence_required=False, language=lang)
    target_months = round(12 * required)
    if not evidence and (stated := stated_experience(candidate.text)) is not None:
        # No employment period in the CV text: the total the CV states, reported as stated, not verified (D48)
        stated_months, line = stated
        lang = ctx.language
        stated_text = duration(stated_months, lang) if stated_months else _say("zero_years", lang)
        reason = _say("experience_stated", lang, stated=stated_text, required=duration(target_months, lang))
        return _result(c, _experience_score(stated_months, target_months), reason, [line], "rule:experience-stated", language=lang)
    if not months:
        return _result(c, 0, _say("experience_none", ctx.language), [], "rule:experience", language=ctx.language)
    reason = _say("experience_verified", ctx.language, span=duration(months, ctx.language), required=duration(target_months, ctx.language))
    return _result(c, _experience_score(months, target_months), reason, evidence, "rule:experience", language=ctx.language)


# One below fit.STRONG_SCORE (fit imports this module): experience short of the requirement never counts as strong (D113)
EXPERIENCE_SHORT_MAX = 74


def _experience_score(months: int, target_months: int) -> float:
    """The share of the required months, as 0..100; short of the requirement at most EXPERIENCE_SHORT_MAX."""
    score = 100 * months / target_months
    return score if months >= target_months else min(score, EXPERIENCE_SHORT_MAX)


# ── certificate ──


def score_certificate(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    named = [name for name, _ in ctx.skills.find_certificates(f"{c.name}\n{c.description}")]
    # Profile certificates count only when their line is in the CV text and names them
    certs = [
        x
        for x in candidate.profile.certificates
        if x.name and line_in_text(x.source, candidate.text) and x.name.casefold() in x.source.casefold()
    ]
    known = {name: line for name, line in ctx.skills.find_certificates(candidate.text)}
    if named:
        scores, reasons, evidence = [], [], []
        for name in dict.fromkeys(named):
            if name in known:
                scores.append(100)
                reasons.append(_say("certificate_verified", ctx.language, name=name))
                evidence.append(known[name].strip())
            else:
                scores.append(0)
                reasons.append(_say("certificate_missing", ctx.language, name=name))
        return _result(c, sum(scores) / len(scores), "; ".join(reasons), evidence, "rule:certificate", language=ctx.language)
    # Generic "Relevant certificates": count job-related certificates
    related = [n for n in known if n not in _LANGUAGE_CERTS]
    others = [x for x in certs if x.name and not any(x.name in n or n in x.name for n in known)]
    points = len(related) + 0.5 * len(others)
    score = 0 if points == 0 else 35 if points < 1 else 70 if points < 2 else 100
    names = related + [x.name for x in others]
    evidence = [known[n].strip() for n in related] + [x.source.strip() for x in others]
    if names:
        reason = _say("certificates_verified", ctx.language, count=len(names), names=", ".join(names[:3]))
    else:
        reason = _say("certificates_none", ctx.language)
    return _result(c, score, reason, evidence, "rule:certificate", language=ctx.language)


# ── education ──


def _clean_en_major(raw: str) -> str:
    words = [w.strip(".,;:()") for w in raw.lower().split()]
    while words and words[0] in _EN_NON_MAJORS:
        words.pop(0)
    while words and words[-1] in _EN_NON_MAJORS:
        words.pop()
    return " ".join(words)


def wanted_majors(text: str) -> list[str]:
    """Majors named in a criterion, e.g. '컴퓨터공학 관련 전공' -> ['컴퓨터공학'], 'Computer science major' -> ['computer science']."""
    majors = []
    for word in re.findall(r"[가-힣]{2,}", text):
        if word in _NOT_MAJORS or not word.endswith(_MAJOR_SUFFIXES):
            continue
        core = word.removesuffix("전공").removesuffix("학과").removesuffix("학부")
        if len(core) >= 2 and core not in _NOT_MAJORS:
            majors.append(core)
    heads = "|".join(_EN_MAJOR_HEADS)
    for m in re.finditer(rf"\b(?:[a-z]+(?:[ \-][a-z]+)?\s+)?(?:{heads})\b", text, re.IGNORECASE):
        if phrase := _clean_en_major(m.group(0)):
            majors.append(phrase)
    for m in re.finditer(r"\b([a-z][a-z\- ]{1,35}?)\s+majors?\b", text, re.IGNORECASE):
        for part in re.split(r"\s*(?:,|/|\bor\b|\band\b)\s*", m.group(1), flags=re.IGNORECASE):
            if phrase := _clean_en_major(part):
                majors.append(phrase)
    for m in re.finditer(r"\b(?:major|degree)\s+in\s+([a-z][a-z\-,/ ]{1,50})", text, re.IGNORECASE):
        for part in re.split(r"\s*(?:,|/|\bor\b|\band\b)\s*", m.group(1), flags=re.IGNORECASE):
            if phrase := _clean_en_major(part):
                majors.append(phrase)
    return list(dict.fromkeys(majors))


def education_target(name: str, description: str) -> tuple[list[str], bool]:
    """(majors named, whether 이공계/STEM is asked). An education criterion must name one of them;
    criteria_service rejects the save otherwise."""
    text = f"{name}\n{description}"
    return wanted_majors(text), any(w in text.lower() for w in _STEM_WORDS)


def score_education(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    """Major relevance against the majors the criterion names; no built-in list of related majors.
    School names are never scored (blocked by the guardrail as a criterion too)."""
    wanted, stem = education_target(c.name, c.description)
    if not wanted and not stem:
        # Saved before a major was required: nothing to compare, so the same neutral score for everyone
        reason = _say("education_neutral", ctx.language)
        return _result(c, EDUCATION_NEUTRAL_SCORE, reason, [], "rule:education", evidence_required=False, language=ctx.language)
    best, best_line, best_reason = 0, "", _say("education_none", ctx.language)
    for e in candidate.profile.education:
        major = e.major.lower()
        # The major counts only when its line is in the CV text and names it
        if not major or not line_in_text(e.source, candidate.text) or major not in e.source.lower():
            continue
        if any(w.lower() in major for w in wanted):
            s, why = 100, _say("education_match", ctx.language, major=e.major)
        elif stem and any(k in major for k in _STEM_MAJOR):
            s, why = 100, _say("education_stem", ctx.language, major=e.major)
        else:
            s, why = 30, _say("education_different", ctx.language, major=e.major)
        if s > best:
            best, best_line, best_reason = s, e.source.strip(), why
    return _result(c, best, best_reason, [best_line] if best_line else [], "rule:education", language=ctx.language)


# ── project / other: LLM rubric, retrieval fallback ──


class RubricOut(BaseModel):
    level: Literal[0, 25, 50, 75, 100]
    reason: str = Field(max_length=300)
    evidence: list[str] = Field(default_factory=list, max_length=3)


def _query(c: Criterion, ctx: ScoringContext) -> str:
    q = f"{c.name}. {c.description}"
    if c.category == "other" and ctx.job.talent_profile:
        q += f" {ctx.job.talent_profile}"
    return q


def score_llm(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    assert ctx.llm is not None
    cleaned = ctx.cleaned_cv(candidate)
    if not cleaned:
        return _retrieval_fallback(c, candidate, ctx)
    clean_items = ctx.clean_chunks(candidate)
    if not clean_items:
        return _result(c, 0, _say("no_evidence", ctx.language), [], f"llm:{ctx.llm.model}", language=ctx.language)
    passages = retrieve(
        _query(c, ctx),
        clean_items,
        ctx.embedder,
        k=4,
        prefer=("project", "experience"),
        chunk_vectors=ctx.clean_chunk_vectors(candidate),
    )
    if not passages:
        return _result(c, 0, _say("no_evidence", ctx.language), [], f"llm:{ctx.llm.model}", language=ctx.language)
    excerpts = "\n---\n".join(escape_tags(p.chunk.text) for p in passages)
    company = (
        f"Company: {escape_tags(ctx.job.company_name)}\nIdeal candidate: {escape_tags(ctx.job.talent_profile)}\n"
        if ctx.job.talent_profile
        else ""
    )
    user = (
        f"{company}Job: {escape_tags(ctx.job.title)}\n"
        f"Criterion: {escape_tags(c.name)}\nCriteria details: {escape_tags(c.description) or '(no description)'}\n\n"
        f"<cv_excerpts>\n{excerpts}\n</cv_excerpts>"
    )
    system = prompt("rubric_score.md", ctx.language)
    for _attempt in range(2):
        try:
            out = ctx.llm.complete_json(system, user, RubricOut, max_tokens=2000)
        except LLMError as e:
            log.warning("rubric scoring failed for criterion %s: %s", c.id, type(e).__name__)
            telemetry.fallback("scoring", "llm_error")
            break
        if out.level == 0:
            return _result(c, 0, out.reason or _say("llm_none", ctx.language), [], f"llm:{ctx.llm.model}", language=ctx.language)
        candidate_quotes = [
            unescape_quote(q, candidate.text)
            for q in out.evidence
            if not cleaned.mentions_removed(q)
        ]
        verified = verify_quotes(candidate_quotes, candidate.text)
        telemetry.quotes("scoring", len(out.evidence), len(verified))
        if verified:
            return _result(c, out.level, out.reason, verified, f"llm:{ctx.llm.model}", language=ctx.language)
        log.info("criterion %s: no evidence quote survived the check, retrying once", c.id)
    else:
        telemetry.fallback("scoring", "no_verified_quote")
    return _retrieval_fallback(c, candidate, ctx)


def _retrieval_fallback(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    """The retrieval score when the rubric cannot run, at most 50: retrieval cannot judge how strongly (D114, D118)."""
    result = score_retrieval(c, candidate, ctx)
    if result.score <= RULES_NEUTRAL_SCORE:
        return result
    return _result(c, RULES_NEUTRAL_SCORE, result.reason, list(result.evidence), result.method, language=ctx.language)


# Relevance (0..1, see retrieval.Passage) → score, without an LLM
_RETRIEVAL_STEPS = ((0.6, 75), (0.4, 50), (0.2, 25))


def score_retrieval(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    query = _query(c, ctx)
    passages = retrieve(
        query,
        ctx.chunks(candidate),
        ctx.embedder,
        k=1,
        prefer=("project", "experience"),
        chunk_vectors=ctx.chunk_vectors(candidate),
    )
    if not passages:
        return _result(c, 0, _say("no_evidence", ctx.language), [], "retrieval", language=ctx.language)
    top = passages[0]
    score = next((s for t, s in _RETRIEVAL_STEPS if top.relevance >= t), 0)
    lines = best_lines(top.chunk.text, query)
    if not score or not lines:
        return _result(c, 0, _say("retrieval_none", ctx.language), [], "retrieval", language=ctx.language)
    reason = _say("retrieval_found", ctx.language, line=lines[0][:60])
    return _result(c, score, reason, lines, "retrieval", language=ctx.language)


def _retrieval_or_neutral(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    """`other` criteria in AI_MODE=rules: the neutral score for everyone (D28); retrieval only shows where the CV mentions
    it, since it cannot judge how strongly (D114, D117)."""
    result = score_retrieval(c, candidate, ctx)
    if ctx.llm is not None:
        return result
    if result.score == 0:
        reason = _say("rules_neutral", ctx.language)
        return _result(c, RULES_NEUTRAL_SCORE, reason, [], "rule:neutral", evidence_required=False, language=ctx.language)
    return _result(c, RULES_NEUTRAL_SCORE, result.reason, list(result.evidence), result.method, language=ctx.language)


def _term_lines(term: str, text: str) -> list[str]:
    """CV lines containing `term`; a term starting or ending with a Latin letter or digit must sit on a word
    boundary ("Excel" does not match "Excellent")."""
    pattern = re.compile(
        (r"(?<![0-9a-z])" if re.match(r"[0-9a-z]", term) else "")
        + re.escape(term)
        + (r"(?![0-9a-z])" if re.search(r"[0-9a-z]$", term) else ""),
        re.IGNORECASE,
    )
    return [line.strip() for line in text.splitlines() if line.strip() and pattern.search(line)]


def score_unlisted_skill(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    """Skill criterion naming no skill of data/skills.yaml (D28), in both AI modes.

    The name's keywords (and the description's) are looked up in the CV text. None found → 0. Found → the retrieval
    score, at least UNLISTED_SKILL_FOUND when a keyword of the name itself is on a CV line (that line is evidence).
    Never the neutral score: that is only for vague `other` criteria.
    """
    name_terms = keywords(c.name)
    terms = list(dict.fromkeys([*name_terms, *keywords(c.description)]))
    if not any(_term_lines(t, candidate.text) for t in terms):
        return _result(c, 0, _say("unlisted_missing", ctx.language), [], "retrieval", language=ctx.language)
    result = score_retrieval(c, candidate, ctx)
    name_lines = [line for t in name_terms for line in _term_lines(t, candidate.text)]
    if not name_lines or result.score >= UNLISTED_SKILL_FOUND:
        return result
    evidence = list(dict.fromkeys([*name_lines[:2], *result.evidence]))
    reason = _say("unlisted_found", ctx.language, name=c.name, line=name_lines[0][:60])
    return _result(c, UNLISTED_SKILL_FOUND, reason, evidence, "retrieval", language=ctx.language)


def score_project_rules(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    """Project criterion without an LLM (D27), from the entries of the project section of the CV text.

    An entry is relevant when it mentions a skill the criterion or the job (title, JD) names, or a keyword of the
    criterion. Any entry: PROJECT_LISTED; one relevant entry: PROJECT_RELEVANT; two or more: PROJECT_RELEVANT_MANY.
    """
    entries = _entries(candidate.text, ("project",))
    if not entries:
        return _result(c, 0, _say("project_none", ctx.language), [], "rule:project", language=ctx.language)
    named = ctx.skills.find_in_text(f"{c.name}\n{c.description}\n{ctx.job.title}\n{ctx.job.description}")
    terms = [w for w in keywords(f"{c.name} {c.description}") if w not in ("프로젝트", "project", "projects")]

    def relevant(entry: list[str]) -> bool:
        body = "\n".join(entry)
        low = body.lower()
        return any(ctx.skills.lines_mentioning(s, body) for s in named) or any(t in low for t in terms)

    hits = [e for e in entries if relevant(e)]
    if not hits:
        reason = _say("project_listed", ctx.language, count=len(entries))
        return _result(c, PROJECT_LISTED, reason, [e[0] for e in entries[:2]], "rule:project", language=ctx.language)
    score = PROJECT_RELEVANT_MANY if len(hits) >= 2 else PROJECT_RELEVANT
    reason = _say("project_relevant", ctx.language, count=len(hits), total=len(entries))
    return _result(c, score, reason, [e[0] for e in hits[:3]], "rule:project", language=ctx.language)


def score_one(c: Criterion, candidate: Candidate, ctx: ScoringContext) -> CriterionResult:
    match c.category:
        case "skill":
            return score_skill(c, candidate, ctx)
        case "experience":
            return score_experience(c, candidate, ctx)
        case "certificate":
            return score_certificate(c, candidate, ctx)
        case "education":
            return score_education(c, candidate, ctx)
        case "project":
            return score_llm(c, candidate, ctx) if ctx.llm is not None else score_project_rules(c, candidate, ctx)
        case _:
            return score_llm(c, candidate, ctx) if ctx.llm is not None else _retrieval_or_neutral(c, candidate, ctx)

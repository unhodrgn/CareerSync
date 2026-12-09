"""CV self-check for the seeker: strengths and things to improve (docs/DECISIONS.md D25).

Rule checks read the masked CV text and the profile version under review. Every rule quote is a line of the
masked text. Some rule findings change what scoring can read (missing headings, periods it cannot read, skills or
certificates added only in the editor, a major it cannot verify, projects without technologies); they are marked
`affects_scoring` and are always included, also next to an LLM review.

The LLM sees only the masked text. A strength needs a `cv_quote` that passes `verify_quotes`, else it is dropped;
an improvement keeps its quote only if it passes. Every item (title and detail) must pass the criteria blocklist
and the interview blocklist; URLs are stripped. An LLM error, or no strength left, falls back to the rules.
"""
import logging
import re
from collections.abc import Sequence
from dataclasses import asdict, dataclass

from pydantic import BaseModel, Field

from ai.career.interview import allowed
from ai.embedding.skills import SkillDictionary
from ai.guardrails.blocklist import Blocklist
from ai.guardrails.cv_clean import CleanCv, clean_cv, unescape_quote
from ai.guardrails.evidence import verify_quotes
from ai.llm import telemetry
from ai.llm.client import LLMClient, LLMError
from ai.lang import DEFAULT_LANGUAGE, duration, say, written_in
from ai.parsing.extract import _RANGE, line_in_text, prompt, verified_experience
from ai.parsing.profile import CvProfile
from ai.parsing.sections import split_sections

log = logging.getLogger(__name__)

MAX_LLM_ITEMS = 5
MAX_STRENGTHS = 5
MAX_IMPROVEMENTS = 10
_URL = re.compile(r"(?:https?://|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|io|dev|net|kr)/\S*", re.IGNORECASE)
_SECTION_LABELS = {
    "experience": {"en": "Experience", "ko": "경력", "vi": "Kinh nghiệm"},
    "project": {"en": "Projects", "ko": "프로젝트", "vi": "Dự án"},
    "education": {"en": "Education", "ko": "학력", "vi": "Học vấn"},
}
# Every rule finding in the three languages (D119); the labels above are headings split_sections reads.
TEXTS = {
    "missing_heading": {"en": "Missing '{label}' heading", "ko": "'{label}' 제목 없음", "vi": "Thiếu tiêu đề '{label}'"},
    "missing_heading_detail": {
        "en": "No '{label}' heading was found in the CV. Put '{label}' on its own line so periods and used skills count toward scoring.",
        "ko": "CV에서 '{label}' 제목을 찾지 못했습니다. 기간과 사용 기술이 점수에 반영되도록 '{label}'을(를) 한 줄에 따로 적어 주세요.",
        "vi": "Không tìm thấy tiêu đề '{label}' trong CV. Hãy đặt '{label}' trên một dòng riêng để thời gian làm việc và kỹ năng đã dùng được tính vào điểm.",
    },
    "dates": {"en": "Unreadable experience dates", "ko": "읽을 수 없는 경력 기간", "vi": "Không đọc được thời gian làm việc"},
    "dates_detail": {
        "en": "Write work periods as 'YYYY.MM ~ YYYY.MM' (or '~ present' for current roles) so experience duration counts toward scoring.",
        "ko": "근무 기간을 'YYYY.MM ~ YYYY.MM'(재직 중이면 '~ 현재') 형식으로 적어야 경력 기간이 점수에 반영됩니다.",
        # The date reader knows 현재/present/now, not "hiện tại" (docs/DECISIONS.md open questions)
        "vi": "Hãy ghi thời gian làm việc theo dạng 'YYYY.MM ~ YYYY.MM' (hoặc '~ present' với công việc hiện tại) để thời gian kinh nghiệm được tính vào điểm.",
    },
    "skills_missing": {"en": "Skills missing from CV text", "ko": "CV 본문에 없는 기술", "vi": "Kỹ năng không có trong nội dung CV"},
    "skills_missing_detail": {
        "en": "{names}: Skills added only on the edit screen are absent from the PDF text and do not count toward scoring. Add them to your PDF and re-upload.",
        "ko": "{names}: 편집 화면에서만 추가한 기술은 PDF 본문에 없어 점수에 반영되지 않습니다. PDF에 추가한 뒤 다시 업로드하세요.",
        "vi": "{names}: Kỹ năng chỉ thêm ở màn hình chỉnh sửa không có trong nội dung PDF nên không được tính điểm. Hãy thêm vào PDF và tải lên lại.",
    },
    "certs_missing": {"en": "Certificates missing from CV text", "ko": "CV 본문에 없는 자격증", "vi": "Chứng chỉ không có trong nội dung CV"},
    "certs_missing_detail": {
        "en": "{names}: Certificates absent from the PDF text do not count toward scoring. Add them to your PDF and re-upload.",
        "ko": "{names}: PDF 본문에 없는 자격증은 점수에 반영되지 않습니다. PDF에 추가한 뒤 다시 업로드하세요.",
        "vi": "{names}: Chứng chỉ không có trong nội dung PDF sẽ không được tính điểm. Hãy thêm vào PDF và tải lên lại.",
    },
    "major": {"en": "Major could not be verified", "ko": "전공을 확인할 수 없음", "vi": "Không xác minh được chuyên ngành"},
    "major_detail": {
        "en": "Include your major (e.g., 'Computer Science') on your education line so postings requiring a major can evaluate it.",
        "ko": "전공을 요구하는 공고에서 평가할 수 있도록 학력 줄에 전공(예: '컴퓨터공학')을 적어 주세요.",
        "vi": "Hãy ghi chuyên ngành (ví dụ 'Khoa học máy tính') trên dòng học vấn để các tin tuyển dụng yêu cầu chuyên ngành có thể đánh giá.",
    },
    "no_tech": {"en": "Project without listed technologies", "ko": "사용 기술이 없는 프로젝트", "vi": "Dự án chưa ghi công nghệ sử dụng"},
    "no_tech_detail": {
        "en": "List the technologies used in this project so your experience with them counts toward skill scoring.",
        "ko": "이 프로젝트에서 사용한 기술을 적어야 해당 기술 경험이 기술 점수에 반영됩니다.",
        "vi": "Hãy liệt kê công nghệ đã dùng trong dự án này để kinh nghiệm với chúng được tính vào điểm kỹ năng.",
    },
    "no_education_detail": {
        "en": "If you have education history, list your school, major, and dates under an '{label}' heading.",
        "ko": "학력이 있다면 '{label}' 제목 아래에 학교, 전공, 기간을 적어 주세요.",
        "vi": "Nếu có quá trình học tập, hãy ghi trường, chuyên ngành và thời gian dưới tiêu đề '{label}'.",
    },
    "quantify": {"en": "Quantify results with numbers", "ko": "성과를 숫자로 나타내기", "vi": "Định lượng kết quả bằng con số"},
    "quantify_detail": {
        "en": "Include measurable outcomes (throughput, improvement percentage, users served, etc.) alongside your work to make impact clear.",
        "ko": "업무와 함께 측정 가능한 성과(처리량, 개선율, 사용자 수 등)를 적으면 성과가 분명해집니다.",
        "vi": "Hãy ghi kết quả đo lường được (thông lượng, phần trăm cải thiện, số người dùng, v.v.) cùng với công việc để thể hiện rõ tác động.",
    },
    "periods": {"en": "Clear employment periods", "ko": "명확한 근무 기간", "vi": "Thời gian làm việc rõ ràng"},
    "periods_detail": {
        "en": "Verified approximately {span} of experience from your CV.",
        "ko": "CV에서 약 {span}의 경력이 확인되었습니다.",
        "vi": "Đã xác minh khoảng {span} kinh nghiệm từ CV của bạn.",
    },
    "skill_used": {"en": "{skill} hands-on experience", "ko": "{skill} 실무 경험", "vi": "Kinh nghiệm thực tế với {skill}"},
    "skill_used_detail": {
        "en": "Used {skill} across {count} experience and project entries.",
        "ko": "경력과 프로젝트 {count}건에서 {skill}을(를) 사용했습니다.",
        "vi": "Đã dùng {skill} trong {count} mục kinh nghiệm và dự án.",
    },
    "certs_ok": {"en": "Verified certificates", "ko": "확인된 자격증", "vi": "Chứng chỉ đã xác minh"},
    "certs_ok_detail": {"en": "Listed in CV: {names}.", "ko": "CV에 기재됨: {names}.", "vi": "Có trong CV: {names}."},
    "tech": {"en": "Projects with clear tech stacks", "ko": "기술 스택이 분명한 프로젝트", "vi": "Dự án ghi rõ công nghệ"},
    "tech_detail": {
        "en": "Found {count} project entries specifying technologies used.",
        "ko": "사용 기술을 명시한 프로젝트 {count}건을 찾았습니다.",
        "vi": "Tìm thấy {count} mục dự án có ghi rõ công nghệ sử dụng.",
    },
}
# Missing these headings changes scoring: periods and skill uses are read from the 경력/프로젝트 sections
_SCORED_SECTIONS = ("experience", "project")


@dataclass(frozen=True)
class ReviewItem:
    title: str
    detail: str
    cv_quote: str | None = None
    affects_scoring: bool = False


@dataclass(frozen=True)
class CvReview:
    strengths: tuple[ReviewItem, ...]
    improvements: tuple[ReviewItem, ...]

    def to_dict(self) -> dict:
        return {"strengths": [asdict(i) for i in self.strengths], "improvements": [asdict(i) for i in self.improvements]}

    @classmethod
    def from_dict(cls, data: dict) -> "CvReview":
        return cls(
            strengths=tuple(ReviewItem(**i) for i in data.get("strengths", [])),
            improvements=tuple(ReviewItem(**i) for i in data.get("improvements", [])),
        )


def _entries(text: str, keys: Sequence[str]) -> list[list[str]]:
    """Entries of the given sections: a line with a period (YYYY.MM ~ …) starts an entry."""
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


# ── Rule checks ──


def scoring_checks(text: str, profile: CvProfile, skills: SkillDictionary, language: str = DEFAULT_LANGUAGE) -> list[ReviewItem]:
    """Findings that change what scoring can read; always shown."""
    lang = language
    items: list[ReviewItem] = []
    sections = {s.key: s for s in split_sections(text)}
    for key in _SCORED_SECTIONS:
        if key not in sections:
            label = say(_SECTION_LABELS[key], lang)
            items.append(ReviewItem(
                say(TEXTS["missing_heading"], lang, label=label),
                say(TEXTS["missing_heading_detail"], lang, label=label),
                affects_scoring=True,
            ))
    if (exp := sections.get("experience")) is not None and not _RANGE.search(exp.text):
        first = next((line.strip() for line in exp.text.splitlines() if line.strip()), None)
        items.append(ReviewItem(
            say(TEXTS["dates"], lang),
            say(TEXTS["dates_detail"], lang),
            first,
            True,
        ))
    missing_skills = [s for s in profile.skills if s.strip() and not skills.lines_mentioning(s, text)]
    if missing_skills:
        items.append(ReviewItem(
            say(TEXTS["skills_missing"], lang),
            say(TEXTS["skills_missing_detail"], lang, names=", ".join(missing_skills[:8])),
            affects_scoring=True,
        ))
    missing_certs = [c.name for c in profile.certificates if c.name.strip() and not line_in_text(c.name, text)]
    if missing_certs:
        items.append(ReviewItem(
            say(TEXTS["certs_missing"], lang),
            say(TEXTS["certs_missing_detail"], lang, names=", ".join(missing_certs[:5])),
            affects_scoring=True,
        ))
    if "education" in sections or profile.education:
        verified = [
            e for e in profile.education
            if e.major.strip() and line_in_text(e.source, text) and line_in_text(e.major, e.source)
        ]
        if not verified:
            items.append(ReviewItem(
                say(TEXTS["major"], lang),
                say(TEXTS["major_detail"], lang),
                affects_scoring=True,
            ))
    no_tech = [e[0] for e in _entries(text, ("project",)) if not skills.find_in_text("\n".join(e))]
    for line in no_tech[:2]:
        items.append(ReviewItem(
            say(TEXTS["no_tech"], lang),
            say(TEXTS["no_tech_detail"], lang),
            line,
            True,
        ))
    return items


def _extra_checks(text: str, language: str = DEFAULT_LANGUAGE) -> list[ReviewItem]:
    """Advice that does not change scoring."""
    items = []
    if "education" not in {s.key for s in split_sections(text)}:
        label = say(_SECTION_LABELS["education"], language)
        items.append(ReviewItem(say(TEXTS["missing_heading"], language, label=label), say(TEXTS["no_education_detail"], language, label=label)))
    flat = [e for e in _entries(text, ("experience", "project")) if len(e) > 1]
    for entry in [e for e in flat if not any(re.search(r"\d", line) for line in e[1:])][:2]:
        items.append(ReviewItem(
            say(TEXTS["quantify"], language),
            say(TEXTS["quantify_detail"], language),
            entry[0],
        ))
    return items


def _strengths(text: str, profile: CvProfile, skills: SkillDictionary, today: str, language: str = DEFAULT_LANGUAGE) -> list[ReviewItem]:
    lang = language
    items = []
    months, lines = verified_experience(text, profile.experiences, today)
    if months:
        items.append(ReviewItem(say(TEXTS["periods"], lang), say(TEXTS["periods_detail"], lang, span=duration(months, lang)), lines[0]))
    entries = _entries(text, ("experience", "project"))
    used = []
    for skill in skills.find_in_text(text):
        hits = [e[0] for e in entries if skills.lines_mentioning(skill, "\n".join(e))]
        if len(hits) >= 2:
            used.append((len(hits), skill, hits[0]))
    for count, skill, line in sorted(used, key=lambda x: -x[0])[:3]:
        items.append(ReviewItem(say(TEXTS["skill_used"], lang, skill=skill), say(TEXTS["skill_used_detail"], lang, skill=skill, count=count), line))
    certs = list(dict.fromkeys(skills.find_certificates(text)))
    if certs:
        names = list(dict.fromkeys(name for name, _ in certs))
        items.append(ReviewItem(say(TEXTS["certs_ok"], lang), say(TEXTS["certs_ok_detail"], lang, names=", ".join(names[:3])), certs[0][1].strip()))
    with_tech = [e[0] for e in _entries(text, ("project",)) if skills.find_in_text("\n".join(e))]
    if len(with_tech) >= 2:
        items.append(ReviewItem(say(TEXTS["tech"], lang), say(TEXTS["tech_detail"], lang, count=len(with_tech)), with_tech[0]))
    return items[:MAX_STRENGTHS]


def review_rules(text: str, profile: CvProfile, skills: SkillDictionary, today: str, language: str = DEFAULT_LANGUAGE) -> CvReview:
    improvements = scoring_checks(text, profile, skills, language) + _extra_checks(text, language)
    return CvReview(tuple(_strengths(text, profile, skills, today, language)), tuple(improvements[:MAX_IMPROVEMENTS]))


# ── LLM ──


class _LlmItem(BaseModel):
    title: str = Field(max_length=100)
    detail: str = Field(max_length=500)
    cv_quote: str | None = Field(None, max_length=500)


class CvReviewLlmOut(BaseModel):
    strengths: list[_LlmItem] = Field(default_factory=list)
    improvements: list[_LlmItem] = Field(default_factory=list)


def _clean(text: str, limit: int) -> str:
    return " ".join(_URL.sub("", text).split())[:limit]


def _validate(
    raw: list[_LlmItem],
    text: str,
    blocklists: Sequence[Blocklist],
    quote_required: bool,
    cleaned: CleanCv | None = None,
) -> list[ReviewItem]:
    out = []
    returned = kept = 0
    for item in raw:
        title, detail = _clean(item.title, 60), _clean(item.detail, 300)
        if not title or not detail:
            continue
        if cleaned is not None and (cleaned.mentions_removed(title) or cleaned.mentions_removed(detail)):
            continue
        quote = unescape_quote(item.cv_quote, text) if item.cv_quote else None
        if quote and cleaned is not None and cleaned.mentions_removed(quote):
            quote = None
        returned += bool(item.cv_quote)
        if quote and not verify_quotes([quote], text):
            quote = None
        kept += quote is not None
        if quote_required and quote is None:
            log.info("CV review strength dropped (quote not in the CV): %s", title)
            continue
        if not allowed(title, detail, (), blocklists):
            log.info("CV review item dropped by a blocklist: %s", title)
            continue
        out.append(ReviewItem(title, detail, quote))
        if len(out) == MAX_LLM_ITEMS:
            break
    telemetry.quotes("cv_review", returned, kept)
    return out


def _validate_review(out: CvReviewLlmOut, text: str, blocklists: Sequence[Blocklist], cleaned: CleanCv) -> CvReview:
    strengths = _validate(out.strengths, text, blocklists, quote_required=True, cleaned=cleaned)
    if not strengths:
        raise LLMError("no verified strength left")
    return CvReview(tuple(strengths), tuple(_validate(out.improvements, text, blocklists, quote_required=False, cleaned=cleaned)))


def review_llm(text: str, blocklists: Sequence[Blocklist], llm: LLMClient, language: str = DEFAULT_LANGUAGE) -> CvReview:
    """The LLM part only (no rule findings); raises LLMError when nothing valid is left."""
    cleaned = clean_cv(text)
    if not cleaned:
        raise LLMError("no usable CV content after cleaning")
    out = llm.complete_json(
        prompt("cv_review.md", language), f"<cv>\n{cleaned.text}\n</cv>", CvReviewLlmOut, max_tokens=3000
    )
    if not written_in([f"{i.title} {i.detail}" for i in [*out.strengths, *out.improvements]], language):
        raise LLMError("wrong_language")
    return _validate_review(out, text, blocklists, cleaned)


def combine(llm_part: CvReview, text: str, profile: CvProfile, skills: SkillDictionary, language: str = DEFAULT_LANGUAGE) -> CvReview:
    """An LLM review with the rule findings that affect scoring first (duplicate titles dropped)."""
    rules = scoring_checks(text, profile, skills, language)
    titles = {i.title for i in rules}
    improvements = rules + [i for i in llm_part.improvements if i.title not in titles]
    return CvReview(llm_part.strengths, tuple(improvements[:MAX_IMPROVEMENTS]))


def make_llm_review(
    text: str, blocklists: Sequence[Blocklist], llm: LLMClient, language: str = DEFAULT_LANGUAGE
) -> tuple[CvReview | None, str]:
    """(LLM part, method) or (None, "rules") when the LLM failed."""
    try:
        return review_llm(text, blocklists, llm, language), f"llm:{llm.model}"
    except LLMError as e:
        log.warning("CV review by LLM failed, using rules: %s", type(e).__name__)
        telemetry.fallback("cv_review", "llm_error")
        return None, "rules"



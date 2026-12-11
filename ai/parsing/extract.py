"""CV / JD structuring: LLM with JSON output when configured, rule-based otherwise.

Input text is already PII-masked. Experience months and skill normalization are always computed
in code, never trusted from the LLM.
"""
import logging
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from ai.embedding.skills import SkillDictionary
from ai.guardrails.cv_clean import clean_cv, escape_tags
from ai.lang import DEFAULT_LANGUAGE, LANGUAGE_NAMES, say
from ai.llm import telemetry
from ai.llm.client import LLMClient, LLMError
from ai.parsing.profile import (
    Certificate,
    CvProfile,
    Education,
    Experience,
    JdAnalysis,
    JdProfile,
    Project,
    SuggestedCriterion,
)
from ai.parsing.sections import split_sections

log = logging.getLogger(__name__)

PROMPT_DIR = Path(__file__).resolve().parents[1] / "prompts" / "v3"
PROMPT_VERSION = "v3"  # v3: every prompt writes in the language it is given (D119)


@lru_cache(maxsize=None)
def _template(name: str) -> str:
    return (PROMPT_DIR / name).read_text(encoding="utf-8")


def prompt(name: str, language: str) -> str:
    """The prompt `name` of PROMPT_DIR, asking for text in `language` (its `{LANGUAGE}` filled)."""
    return _template(name).replace("{LANGUAGE}", LANGUAGE_NAMES[language])


# ── Dates ──

_YM = r"(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*월?"
_RANGE = re.compile(
    _YM + r"\s*[~\-–—]\s*(?:" + _YM + r"|(현재|재직\s*중|재학\s*중|진행\s*중|present|now))",
    re.IGNORECASE,
)
_SINGLE = re.compile(_YM)


def _ym(year: str, month: str) -> str | None:
    y, m = int(year), int(month)
    return f"{y:04d}-{m:02d}" if 1950 <= y <= 2100 and 1 <= m <= 12 else None


def months_between(start: str | None, end: str | None, today: str) -> int:
    if not start:
        return 0
    end = end or today
    sy, sm = map(int, start.split("-"))
    ey, em = map(int, end.split("-"))
    return max(0, (ey - sy) * 12 + (em - sm) + 1)


def total_experience_months(experiences: list[Experience], today: str) -> int:
    """Total months with overlapping periods counted once."""
    spans = []
    for e in experiences:
        if not e.start:
            continue
        sy, sm = map(int, e.start.split("-"))
        ey, em = map(int, (e.end or today).split("-"))
        a, b = sy * 12 + sm, ey * 12 + em
        if b >= a:
            spans.append((a, b))
    total, cur = 0, None
    for a, b in sorted(spans):
        if cur is None or a > cur[1] + 1:
            if cur:
                total += cur[1] - cur[0] + 1
            cur = [a, b]
        else:
            cur[1] = max(cur[1], b)
    if cur:
        total += cur[1] - cur[0] + 1
    return total


def _squash(s: str) -> str:
    return " ".join(s.split()).casefold()


def line_in_text(line: str, text: str) -> bool:
    """`line` appears in `text` exactly, ignoring whitespace and case (no fuzzy match: seekers can edit `line`)."""
    return bool(line.strip()) and _squash(line) in _squash(text)


def _period(line: str) -> tuple[str, str | None] | None:
    m = _RANGE.search(line)
    if not m or not (start := _ym(m.group(1), m.group(2))):
        return None
    return start, _ym(m.group(3), m.group(4)) if m.group(3) else None


def verified_experience(text: str, experiences: list[Experience], today: str) -> tuple[int, list[str]]:
    """Experience months read from the CV text itself, and the lines they come from.

    Seekers can edit the structured profile (dates, `source`), so neither is trusted: the periods
    (YYYY.MM ~ YYYY.MM / 현재) are taken from the lines of the 경력 section of the masked text.
    Without such a section, a profile entry counts only if its `source` line is in the text and
    has a period, and the dates are read from that line. Overlaps are counted once.
    """
    lines = [
        line.strip()
        for s in split_sections(text)
        if s.key == "experience"
        for line in s.text.splitlines()
        if _period(line)
    ]
    if not lines:
        lines = [e.source.strip() for e in experiences if line_in_text(e.source, text) and _period(e.source)]
    lines = list(dict.fromkeys(lines))
    spans = [Experience(start=start, end=end) for start, end in map(_period, lines)]
    return total_experience_months(spans, today), lines


# ── Stated total experience (docs/DECISIONS.md D48) ──

# Most months a stated total may claim; a larger number is a typo or not a duration
_STATED_MAX_MONTHS = 50 * 12
_BULLET = r"^[\s\-•*·▪■]*"
# After a label value: "이상" / "+" / "trở lên" (or more: open-ended), "차" (N년차), then an optional note in brackets
_TAIL = r"\s*(?:(?P<more>이상|\+|or\s+more|trở\s+lên)|차)?\s*(?:[(\[].*)?$"


def _duration(years: str, months: str, *, unit_optional: bool = False) -> str:
    """A duration in one language: "2년", "2년 6개월", "6개월", "2~4년" / "2년~4년" / "5+ years".
    Groups: y, m, mo (the lower bound), y_hi / y_hi2 / mo_hi (the upper bound of a range), plus (open-ended)."""
    y_unit = f"(?:{years})" + ("?" if unit_optional else "")
    return (
        rf"(?:(?P<y>\d{{1,2}})(?:\s*[~\-–]\s*(?P<y_hi>\d{{1,2}}))?\s*(?P<plus>\+)?\s*{y_unit}"
        rf"(?:\s*[~\-–]\s*(?P<y_hi2>\d{{1,2}})\s*(?:{years}))?"
        rf"(?:\s*(?P<m>\d{{1,2}})\s*(?:{months}))?"
        rf"|(?P<mo>\d{{1,2}})(?:\s*[~\-–]\s*(?P<mo_hi>\d{{1,2}}))?\s*(?:{months}))"
    )


_KO = _duration("년", "개월")
_EN = _duration(r"years?|yrs?", r"months?")
_EN_BARE = _duration(r"years?|yrs?", r"months?", unit_optional=True)
_VI = _duration("năm", "tháng")
_VI_BARE = _duration("năm", "tháng", unit_optional=True)
_STATED = tuple(
    re.compile(_BULLET + p, re.IGNORECASE)
    for p in (
        # 경력: 2년 · 총 경력 5년 · 경력 기간: 1년 6개월 (the value must be a duration, so "경력 및 주요 활동" never matches)
        rf"(?:총\s*)?경력(?:\s*기간)?\s*[:：]?\s*{_KO}{_TAIL}",
        # Years of experience: 5 · Total experience: 5 years
        rf"(?:total\s+)?years\s+of\s+(?:[a-z]+\s+)?experience\s*[:：]\s*{_EN_BARE}{_TAIL}",
        rf"(?:total\s+)?(?:work\s+|professional\s+)?experience\s*[:：]\s*{_EN}{_TAIL}",
        # 5 years of experience … · Over 5+ years of professional experience …
        rf"(?:(?P<over>over\s+|more\s+than\s+)|total\s+of\s+)?{_EN}\s+of\s+(?:[a-z][a-z\-]*\s+){{0,2}}experience\b",
        # Số năm kinh nghiệm: 6 (years of experience) · Kinh nghiệm: 3 năm (experience: 3 years)
        rf"(?:tổng\s+)?số\s+năm\s+kinh\s+nghiệm\s*[:：]?\s*{_VI_BARE}{_TAIL}",
        rf"(?:tổng\s+)?kinh\s+nghiệm(?:\s+làm\s+việc)?\s*[:：]\s*{_VI}{_TAIL}",
        # 3 năm kinh nghiệm … (3 years of experience …)
        rf"{_VI}\s+kinh\s+nghiệm\b",
    )
)


@dataclass(frozen=True)
class StatedExperience:
    """One stated total experience line of the CV text."""

    low_months: int  # what the line states at least (a range's lower bound)
    high_months: int | None  # what it states at most; None when open-ended ("5년 이상", "5+ years", "over 5 years")
    line: str  # the line, as it appears in the text


def _group(m: re.Match, name: str) -> str | None:
    return m.groupdict().get(name)


def stated_experience_candidates(text: str) -> list[StatedExperience]:
    """Every stated total experience line of the CV text, in order (see `stated_experience`), with the upper bound of
    a range and whether the statement is open-ended. Used where a range or several statements matter (D50)."""
    found: list[StatedExperience] = []
    for raw in text.splitlines():
        line = unicodedata.normalize("NFC", raw.strip())
        if not line or not any(ch.isdigit() for ch in line):
            continue
        for pattern in _STATED:
            if m := pattern.match(line):
                if m["mo"] is not None:
                    low = int(m["mo"])
                    high = int(m["mo_hi"]) if m["mo_hi"] is not None else low
                else:
                    extra = int(m["m"] or 0)
                    low = 12 * int(m["y"]) + extra
                    upper = m["y_hi"] or m["y_hi2"]
                    high = 12 * int(upper) + extra if upper is not None else low
                if any(_group(m, g) for g in ("plus", "more", "over")):
                    high = None
                elif high < low:
                    high = low
                if low <= _STATED_MAX_MONTHS:
                    found.append(StatedExperience(low, high, raw.strip()))
                break
    return found


def stated_experience(text: str) -> tuple[int, str] | None:
    """The total experience the CV states on a line of its own text, e.g. "경력: 2년", "총 경력 5년",
    "5 years of experience", "Số năm kinh nghiệm: 6": (months, that line), or None when no line states one.

    Read only from the (masked) CV text, never from the editable profile. A range counts its lower bound
    ("2~4년" → 2 years); several stated lines count the smallest; a number that is not a plausible duration
    (e.g. "2020년") is not read. Unlike `verified_experience`, nothing here is checked against employment
    periods: callers must report it as stated, not verified.
    """
    found = stated_experience_candidates(text)
    if not found:
        return None
    smallest = min(found, key=lambda s: s.low_months)
    return smallest.low_months, smallest.line


# ── Rule-based CV structuring ──

_DEGREES = (
    ("박사", "Doctorate"), ("ph.d", "Doctorate"), ("phd", "Doctorate"), ("doctorate", "Doctorate"),
    ("석사", "Master"), ("master", "Master"), ("m.s.", "Master"), ("m.eng", "Master"),
    ("전문학사", "Associate"), ("associate", "Associate"),
    ("학사", "Bachelor"), ("대학교", "Bachelor"), ("대학", "Bachelor"),
    ("bachelor", "Bachelor"), ("b.s.", "Bachelor"), ("b.a.", "Bachelor"), ("b.eng", "Bachelor"),
    ("university", "Bachelor"),
    ("고등학교", "High School"), ("high school", "High School"),
)
_MAJOR_END = ("학과", "학부", "공학", "전공", "과학", "학")


def _major(line: str) -> str:
    for word in re.findall(r"[가-힣A-Za-z]+", line):
        if "대학" in word or "고등학교" in word or word in ("학사", "석사", "박사", "전문학사"):
            continue
        if word.endswith(_MAJOR_END) and len(word) >= 3:
            return word
    m = re.search(r"(?:major|전공)\s*[:：]?\s*([A-Za-z가-힣0-9 &/\-]{2,50})", line, re.IGNORECASE)
    if m:
        return m.group(1).strip(" .|,/()")
    m = re.search(
        r"\b(?:b\.?s\.?|b\.?a\.?|b\.?eng\.?|m\.?s\.?|m\.?eng\.?|ph\.?d\.?|bachelor(?:'s)?|master(?:'s)?|doctorate|associate(?:'s)?)"
        r"\s+(?:of\s+(?:science|arts|engineering)\s+)?in\s+([^,|\n()]{2,50})",
        line,
        re.IGNORECASE,
    )
    return m.group(1).strip(" .|,/()") if m else ""


def _clean(line: str) -> str:
    return re.sub(r"^[\s•\-*·▪■□●○◆◇▶▷]+", "", line).strip()


def _experiences(text: str) -> list[Experience]:
    out = []
    lines = [l for l in text.splitlines() if l.strip()]
    for i, line in enumerate(lines):
        m = _RANGE.search(line)
        if not m:
            continue
        start = _ym(m.group(1), m.group(2))
        end = _ym(m.group(3), m.group(4)) if m.group(3) else None
        rest = _clean(_RANGE.sub(" ", line))
        parts = [p.strip() for p in re.split(r"\s*[|/,]\s*|\s{2,}", rest) if p.strip()]
        desc = []
        for nxt in lines[i + 1 : i + 6]:
            if _RANGE.search(nxt):
                break
            desc.append(_clean(nxt))
        out.append(
            Experience(
                org=(parts[0] if parts else "")[:100],
                role=(" ".join(parts[1:]) if len(parts) > 1 else "")[:100],
                start=start,
                end=end,
                description="\n".join(desc)[:2000],
                source=line.strip()[:500],
            )
        )
    return out


def _projects(text: str, skills: SkillDictionary) -> list[Project]:
    out, cur = [], None
    for line in text.splitlines():
        if not line.strip():
            continue
        is_item = bool(_RANGE.search(line)) or not re.match(r"^\s*[•\-*·▪]", line)
        if is_item and (cur is None or cur["desc"]):
            if cur:
                out.append(cur)
            cur = {"name": _clean(_RANGE.sub(" ", line))[:200], "source": line.strip()[:500], "desc": []}
        elif cur is None:
            cur = {"name": _clean(line)[:200], "source": line.strip()[:500], "desc": []}
        else:
            cur["desc"].append(_clean(line))
    if cur:
        out.append(cur)
    projects = []
    for p in out:
        desc = "\n".join(p["desc"])
        projects.append(
            Project(
                name=p["name"],
                tech=skills.find_in_text(f"{p['name']}\n{desc}"),
                description=desc[:2000],
                source=p["source"],
            )
        )
    return projects


def _education(text: str) -> list[Education]:
    out = []
    for line in text.splitlines():
        low = line.lower()
        degree = next((d for k, d in _DEGREES if k in low), "")
        major = _major(line)
        if not degree and not major:
            continue
        school = re.search(
            r"([가-힣A-Za-z]+(?:대학교|대학|고등학교)|[A-Za-z0-9'&.\-]+(?: [A-Za-z0-9'&.\-]+){0,5} (?:University|College|Institute of Technology|High School))",
            line,
        )
        out.append(
            Education(
                school=school.group(1)[:100] if school else "",
                major=major[:100],
                degree=degree,
                source=line.strip()[:500],
            )
        )
    return out


def _certificates(text: str, sections_text: str | None, skills: SkillDictionary) -> list[Certificate]:
    out, seen = [], set()
    for name, line in skills.find_certificates(text):
        if name not in seen:
            seen.add(name)
            m = _SINGLE.search(line)
            out.append(Certificate(name=name, date=_ym(m.group(1), m.group(2)) if m else None, source=line.strip()[:500]))
    for line in (sections_text or "").splitlines():
        name = _clean(_SINGLE.sub(" ", line))
        if name and len(name) <= 40 and name not in seen and not any(name in s for s in seen):
            seen.add(name)
            m = _SINGLE.search(line)
            out.append(Certificate(name=name, date=_ym(m.group(1), m.group(2)) if m else None, source=line.strip()[:500]))
    return out


def structure_cv_rules(text: str, skills: SkillDictionary) -> CvProfile:
    sections = split_sections(text)
    by_key: dict[str, str] = {}
    for s in sections:
        by_key[s.key] = f"{by_key.get(s.key, '')}\n{s.text}".strip()
    exp_text = by_key.get("experience") or "\n".join(s.text for s in sections if s.key in ("other", "summary"))
    return CvProfile(
        skills=skills.find_in_text(text),
        experiences=_experiences(exp_text),
        projects=_projects(by_key.get("project", ""), skills),
        education=_education(by_key.get("education", "")),
        certificates=_certificates(text, by_key.get("certificate"), skills),
        summary="",
    )


# ── Public API ──


def normalize_profile(profile: CvProfile, skills: SkillDictionary) -> CvProfile:
    """Canonical skill names, deduplicated; project tech normalized the same way."""
    data = profile.model_copy(deep=True)
    data.skills = skills.normalize_list(data.skills)
    for p in data.projects:
        p.tech = skills.normalize_list(p.tech)
    return data


def structure_cv(
    masked_text: str, skills: SkillDictionary, llm: LLMClient | None, language: str = DEFAULT_LANGUAGE
) -> tuple[CvProfile, str]:
    """Returns (profile, method). Method is "llm:<model>" or "rules". The LLM writes the summary in `language` (rules: none)."""
    if llm is not None:
        cleaned = clean_cv(masked_text)
        if cleaned:
            try:
                profile = llm.complete_json(
                    prompt("cv_structure.md", language), f"<cv>\n{cleaned.text}\n</cv>", CvProfile, max_tokens=8000
                )
                return normalize_profile(profile, skills), f"llm:{llm.model}"
            except LLMError as e:
                log.warning("CV structuring by LLM failed, using rules: %s", type(e).__name__)
                telemetry.fallback("cv_structure", "llm_error")
    return normalize_profile(structure_cv_rules(masked_text, skills), skills), "rules"


# "3년 이상", "3~5년" (lower bound), "5+ years", "3 năm"; not a year like "2020년", not an age like "under 40 years old"
_YEARS = re.compile(
    r"(?<!\d)(\d{1,2})\s*(?:[~\-–]\s*\d{1,2}\s*)?\+?\s*(?:년|years?\b|năm)(?!\s*(?:old|of\s+age)\b)", re.IGNORECASE
)
# JdProfile.min_years' upper bound: a larger number ("50 years of history") is no minimum experience
_MAX_MIN_YEARS = 30


# JD section headings (a whole line, bullets/brackets/colons ignored), for analyze_jd_rules (D27)
_JD_HEADINGS = {
    "required": ("자격 요건", "자격요건", "필수 요건", "필수요건", "필수 자격", "필수 사항", "필수사항", "지원 자격", "지원자격",
                 "필수", "requirements", "qualifications", "required qualifications",
                 "yêu cầu", "yêu cầu công việc", "yêu cầu ứng viên"),
    "preferred": ("우대 사항", "우대사항", "우대 조건", "우대조건", "우대", "preferred", "preferred qualifications", "nice to have",
                  "ưu tiên", "điểm cộng"),
    "other": ("주요 업무", "주요업무", "담당 업무", "담당업무", "업무 내용", "업무내용", "근무 조건", "근무조건", "복리후생", "혜택",
              "전형 절차", "채용 절차", "회사 소개", "팀 소개", "responsibilities", "benefits",
              "mô tả công việc", "quyền lợi"),
}
_JD_HEADING_LOOKUP = {h: key for key, words in _JD_HEADINGS.items() for h in words}
_JD_HEADING_STRIP = re.compile(r"^[\s#*■□●○◆◇▶▷•\-\[\]【】<>()]+|[\s:：\[\]【】<>()]+$")


def jd_sections(text: str) -> dict[str, str]:
    """Text under the 자격 요건/필수 ("required") and 우대 ("preferred") headings of a JD; missing headings are absent."""
    out: dict[str, list[str]] = {}
    key = None
    for line in text.splitlines():
        heading = _JD_HEADING_LOOKUP.get(_JD_HEADING_STRIP.sub("", line).strip().lower())
        if heading is not None:
            key = heading
            out.setdefault(key, [])
        elif key is not None:
            out[key].append(line)
    return {k: "\n".join(v) for k, v in out.items() if k != "other"}


def analyze_jd_rules(
    title: str, text: str, min_years: int | None, skills: SkillDictionary, language: str = DEFAULT_LANGUAGE
) -> JdAnalysis:
    sections = jd_sections(text)
    if "required" in sections:
        # Headed JD (D27): required skills only from 자격 요건/필수, preferred from 우대 — not from 주요 업무 or the intro
        required_part, preferred_part = sections["required"], sections.get("preferred", "")
        required = skills.find_in_text(required_part)
    else:
        m = re.search(r"(우대\s*사항|우대|preferred)", text, re.IGNORECASE)
        required_part, preferred_part = (text[: m.start()], text[m.start():]) if m else (text, "")
        required = skills.find_in_text(f"{title}\n{required_part}")
    preferred = [s for s in skills.find_in_text(preferred_part) if s not in required]
    if min_years is None:
        min_years = next((int(y.group(1)) for y in _YEARS.finditer(required_part) if int(y.group(1)) <= _MAX_MIN_YEARS), None)
    certs = [name for name, _ in skills.find_certificates(text)]
    profile = JdProfile(
        required_skills=required, preferred_skills=preferred, min_years=min_years, certificates=certs, education=""
    )
    return JdAnalysis(profile=profile, criteria=suggest_criteria(profile, language))


TEXTS = {
    "skill_name": {"en": "{skill} proficiency", "ko": "{skill} 활용 능력", "vi": "Thành thạo {skill}"},
    "skill_description": {
        "en": "Hands-on experience using {skill} in work or projects",
        "ko": "업무나 프로젝트에서 {skill}을(를) 직접 사용한 경험",
        "vi": "Kinh nghiệm thực tế sử dụng {skill} trong công việc hoặc dự án",
    },
    "experience_name": {"en": "{years}+ years of experience", "ko": "{years}년 이상 경력", "vi": "Từ {years} năm kinh nghiệm"},
    "experience_description": {"en": "Relevant work experience", "ko": "관련 업무 경력", "vi": "Kinh nghiệm làm việc liên quan"},
    "project_name": {"en": "Project experience", "ko": "프로젝트 경험", "vi": "Kinh nghiệm dự án"},
    "project_description": {
        "en": "Project experience and personal role relevant to the job",
        "ko": "직무와 관련된 프로젝트 경험과 본인의 역할",
        "vi": "Kinh nghiệm dự án và vai trò cá nhân liên quan đến công việc",
    },
    "certificate_name": {"en": "Relevant certificates", "ko": "관련 자격증", "vi": "Chứng chỉ liên quan"},
}


def suggest_criteria(profile: JdProfile, language: str = DEFAULT_LANGUAGE) -> list[SuggestedCriterion]:
    """A starting criteria set from the JD, written in `language`; the recruiter edits it and the guardrail checks it on save."""
    items: list[tuple[str, str, str, int]] = []
    for s in profile.required_skills[:3]:
        items.append((say(TEXTS["skill_name"], language, skill=s), say(TEXTS["skill_description"], language, skill=s), "skill", 3))
    if profile.min_years:
        name = say(TEXTS["experience_name"], language, years=profile.min_years)
        items.append((name, say(TEXTS["experience_description"], language), "experience", 2))
    items.append((say(TEXTS["project_name"], language), say(TEXTS["project_description"], language), "project", 2))
    if profile.certificates:
        items.append((say(TEXTS["certificate_name"], language), ", ".join(profile.certificates[:3]), "certificate", 1))
    total = sum(w for *_, w in items)
    weights = [max(1, round(100 * w / total)) for *_, w in items]
    weights[0] += 100 - sum(weights)
    return [
        SuggestedCriterion(name=n[:50], description=d[:500], category=c, weight=w)
        for (n, d, c, _), w in zip(items, weights, strict=True)
    ]


_CATEGORIES = {"skill", "experience", "project", "certificate", "education", "other"}


def fix_weights(items: list[SuggestedCriterion]) -> list[SuggestedCriterion]:
    """Keep at most 10 valid items and rescale weights to integers summing to 100."""
    items = [i for i in items if i.category in _CATEGORIES and i.name.strip()][:10]
    if not items:
        return []
    total = sum(i.weight for i in items)
    weights = [max(1, round(100 * i.weight / total)) for i in items]
    weights[weights.index(max(weights))] += 100 - sum(weights)
    return [i.model_copy(update={"weight": w}) for i, w in zip(items, weights, strict=True)]


def _finalize_jd_analysis(result: JdAnalysis, min_years: int | None, skills: SkillDictionary, language: str = DEFAULT_LANGUAGE) -> JdAnalysis:
    result.profile.required_skills = skills.normalize_list(result.profile.required_skills)
    result.profile.preferred_skills = skills.normalize_list(result.profile.preferred_skills)
    if min_years is not None:
        result.profile.min_years = min_years
    result.criteria = fix_weights(result.criteria) or suggest_criteria(result.profile, language)
    return result


def analyze_jd(
    title: str, text: str, min_years: int | None, skills: SkillDictionary, llm: LLMClient | None, language: str = DEFAULT_LANGUAGE
) -> tuple[JdAnalysis, str]:
    if llm is not None:
        try:
            result = llm.complete_json(
                prompt("jd_analyze.md", language), f"<title>{escape_tags(title)}</title>\n<jd>\n{escape_tags(text)}\n</jd>", JdAnalysis, max_tokens=4000
            )
            return _finalize_jd_analysis(result, min_years, skills, language), f"llm:{llm.model}"
        except LLMError as e:
            log.warning("JD analysis by LLM failed, using rules: %s", type(e).__name__)
            telemetry.fallback("jd_analysis", "llm_error")
    return analyze_jd_rules(title, text, min_years, skills, language), "rules"



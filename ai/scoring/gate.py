"""Required criteria gate (docs/DECISIONS.md D50), MVP: the job's minimum experience.

A status next to Fit, never part of it: PASS when every reliably verifiable hard requirement is met, FAIL when the CV
text explicitly shows one is not met, REVIEW when the information is missing, conflicting or ambiguous. The only hard
requirement in the MVP is `job_postings.min_experience_years` (NULL or 0 = no requirement); criteria, their scores and
preferred items are never read, so a criterion scored 0 cannot cause FAIL.

Experience comes from the masked CV text only, never from the editable profile (CLAUDE.md AI rule 14): employment
periods first (`verified_experience`), the stated total (`stated_experience_candidates`, D48) only when the text has no
period. Ambiguity can block PASS but never produces FAIL. Pure, rules only: no LLM, no database.

The gate is a recommendation filter, not a hiring decision: it never changes an application (AI rule 5).
"""
from dataclasses import dataclass
from datetime import date
from typing import Literal

from ai.lang import DEFAULT_LANGUAGE, duration, say
from ai.parsing.extract import StatedExperience, stated_experience_candidates, verified_experience
from ai.parsing.profile import Experience

GateStatus = Literal["PASS", "FAIL", "REVIEW"]
MIN_EXPERIENCE = "min_experience"
MIN_EXPERIENCE_SOURCE = "job.min_experience_years"
# The reasons, in the language of whoever reads the gate (D119): it is computed on each request
TEXTS = {
    "need": {"en": "minimum {years} years of experience", "ko": "최소 경력 {years}년", "vi": "tối thiểu {years} năm kinh nghiệm"},
    "need_one": {"en": "minimum 1 year of experience", "ko": "최소 경력 1년", "vi": "tối thiểu 1 năm kinh nghiệm"},
    "zero_years": {"en": "0 years", "ko": "0년", "vi": "0 năm"},
    "pass_periods": {
        "en": "About {span} from employment periods ({need})",
        "ko": "재직 기간 기준 약 {span}({need})",
        "vi": "Khoảng {span} theo thời gian làm việc ({need})",
    },
    "fail_periods": {
        "en": "Employment periods ~{span}, stated experience {stated}: below {need}",
        "ko": "재직 기간 약 {span}, 기재된 경력 {stated}: {need}에 못 미침",
        "vi": "Thời gian làm việc khoảng {span}, kinh nghiệm tự khai {stated}: thấp hơn {need}",
    },
    "review_mismatch": {
        "en": "Employment periods (~{span}) do not match stated experience ({stated}); review needed",
        "ko": "재직 기간(약 {span})과 기재된 경력({stated})이 일치하지 않아 검토가 필요함",
        "vi": "Thời gian làm việc (khoảng {span}) không khớp với kinh nghiệm tự khai ({stated}); cần xem xét",
    },
    "review_periods_below": {
        "en": "About {span} from employment periods: below {need}, though unrecognized periods may exist; review needed",
        "ko": "재직 기간 기준 약 {span}: {need}에 못 미치지만 인식되지 않은 기간이 있을 수 있어 검토가 필요함",
        "vi": "Khoảng {span} theo thời gian làm việc: thấp hơn {need}, nhưng có thể còn giai đoạn chưa nhận diện được; cần xem xét",
    },
    "review_none": {
        "en": "No experience information could be verified in the CV; review needed",
        "ko": "CV에서 경력 정보를 확인할 수 없어 검토가 필요함",
        "vi": "Không xác minh được thông tin kinh nghiệm trong CV; cần xem xét",
    },
    "pass_stated": {
        "en": "Stated experience {stated} ({need}); employment periods could not be verified",
        "ko": "기재된 경력 {stated}({need}), 재직 기간은 확인할 수 없음",
        "vi": "Kinh nghiệm tự khai {stated} ({need}); không xác minh được thời gian làm việc",
    },
    "fail_stated": {
        "en": "Stated experience {stated}: below {need}",
        "ko": "기재된 경력 {stated}: {need}에 못 미침",
        "vi": "Kinh nghiệm tự khai {stated}: thấp hơn {need}",
    },
    "review_conflict": {
        "en": "Conflicting stated experience totals ({stated}); review needed",
        "ko": "기재된 총경력이 서로 달라({stated}) 검토가 필요함",
        "vi": "Tổng kinh nghiệm tự khai mâu thuẫn ({stated}); cần xem xét",
    },
    "review_stated_only": {
        "en": "Stated experience ({stated}) alone cannot confirm {need}; review needed",
        "ko": "기재된 경력({stated})만으로는 {need}을(를) 확인할 수 없어 검토가 필요함",
        "vi": "Chỉ dựa vào kinh nghiệm tự khai ({stated}) thì không thể xác nhận {need}; cần xem xét",
    },
    "no_requirement": {
        "en": "No minimum experience requirement",
        "ko": "최소 경력 요건 없음",
        "vi": "Không yêu cầu kinh nghiệm tối thiểu",
    },
}
NO_REQUIREMENT_REASON = say(TEXTS["no_requirement"], DEFAULT_LANGUAGE)


@dataclass(frozen=True)
class RequirementCheck:
    kind: str  # "min_experience"
    source: str  # where the requirement comes from: "job.min_experience_years"
    required_months: int
    candidate_months: int | None  # the experience the decision used; None when the CV gives none
    basis: Literal["periods", "stated"] | None  # periods = verified_experience, stated = the CV's stated total
    status: GateStatus
    reason: str  # one sentence, in the reader's language
    evidence: tuple[str, ...] = ()  # CV lines: period lines or stated lines


@dataclass(frozen=True)
class RequiredGate:
    status: GateStatus
    checks: tuple[RequirementCheck, ...] = ()
    # Shown when there is no check (e.g. no minimum set)
    reason: str = ""


def _stated_text(s: StatedExperience, language: str) -> str:
    if s.high_months is None:
        return f"{duration(s.low_months, language)}+"
    if s.high_months != s.low_months:
        return f"{duration(s.low_months, language)}–{duration(s.high_months, language)}"
    return duration(s.low_months, language) if s.low_months else say(TEXTS["zero_years"], language)


def _relation(s: StatedExperience, required: int) -> Literal["met", "below", "crossing"]:
    """met: the statement's lower bound reaches the minimum; below: even its upper bound does not; else crossing."""
    if s.low_months >= required:
        return "met"
    if s.high_months is not None and s.high_months < required:
        return "below"
    return "crossing"


def _check(status: GateStatus, required: int, months: int | None, basis, reason: str, evidence) -> RequirementCheck:
    return RequirementCheck(
        MIN_EXPERIENCE, MIN_EXPERIENCE_SOURCE, required, months, basis, status, reason, tuple(dict.fromkeys(evidence))
    )


def min_experience_check(
    text: str, experiences: list[Experience], min_years: int, today: str, language: str = DEFAULT_LANGUAGE
) -> RequirementCheck:
    required = 12 * min_years
    need = say(TEXTS["need_one" if min_years == 1 else "need"], language, years=min_years)

    def text_of(key: str, **values: object) -> str:
        return say(TEXTS[key], language, need=need, **values)

    def span(months: int) -> str:
        return duration(months, language)

    def stated_of(items: list[StatedExperience]) -> str:
        return ", ".join(_stated_text(s, language) for s in items)

    months, period_lines = verified_experience(text, experiences, today)
    stated = stated_experience_candidates(text)
    stated_lines = [s.line for s in stated]

    if period_lines:
        if months >= required:
            # Employment periods take priority (D48); a lower stated total does not block them
            return _check("PASS", required, months, "periods", text_of("pass_periods", span=span(months)), period_lines)
        if stated and all(_relation(s, required) == "below" for s in stated):
            reason = text_of("fail_periods", span=span(months), stated=stated_of(stated))
            return _check("FAIL", required, months, "periods", reason, [*period_lines, *stated_lines])
        if stated:
            reason = text_of("review_mismatch", span=span(months), stated=stated_of(stated))
            return _check("REVIEW", required, months, "periods", reason, [*period_lines, *stated_lines])
        # Periods alone below the minimum: some periods may not be recognized (e.g. years without months)
        return _check("REVIEW", required, months, "periods", text_of("review_periods_below", span=span(months)), period_lines)

    if not stated:
        return _check("REVIEW", required, None, None, text_of("review_none"), [])
    relations = {_relation(s, required) for s in stated}
    lowest = min(s.low_months for s in stated)
    stated_part = stated_of(stated)
    if relations == {"met"}:
        return _check("PASS", required, lowest, "stated", text_of("pass_stated", stated=stated_part), stated_lines)
    if relations == {"below"}:
        highest = max(s.high_months for s in stated)  # every one is bounded when all are below
        return _check("FAIL", required, highest, "stated", text_of("fail_stated", stated=stated_part), stated_lines)
    if len(stated) > 1 and "crossing" not in relations:
        reason = text_of("review_conflict", stated=stated_part)
    else:
        reason = text_of("review_stated_only", stated=stated_part)
    return _check("REVIEW", required, lowest, "stated", reason, stated_lines)


def required_gate(
    text: str, experiences: list[Experience], min_years: int | None, today: date | str, language: str = DEFAULT_LANGUAGE
) -> RequiredGate:
    """Gate status of one CV (masked text + its profile's experiences, used only as `verified_experience` uses them)
    against one job's `min_experience_years`, with reasons in `language`. `today` is a date or "YYYY-MM" (for periods
    ending 현재/present)."""
    if not min_years:
        return RequiredGate("PASS", (), say(TEXTS["no_requirement"], language))
    month = today.strftime("%Y-%m") if isinstance(today, date) else today
    check = min_experience_check(text, experiences, min_years, month, language)
    return RequiredGate(check.status, (check,))

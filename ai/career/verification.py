"""Evidence-grounded recruiter interview questions, never hiring decisions.

Only professionally relevant quotes from the PII-masked and scrubbed CV are used.
The algorithm returns up to three questions and may legitimately return none.
"""
import logging
import re
from dataclasses import dataclass
from typing import Sequence

from pydantic import BaseModel, Field

from ai.career.interview import CriterionInfo, allowed
from ai.guardrails.blocklist import Blocklist
from ai.guardrails.cv_clean import clean_cv, escape_tags
from ai.guardrails.evidence import verify_quotes
from ai.guardrails.sensitive import is_sensitive
from ai.llm import telemetry
from ai.llm.client import LLMClient, LLMError
from ai.lang import DEFAULT_LANGUAGE, say, written_in
from ai.parsing.extract import prompt

log = logging.getLogger(__name__)
MAX_QUESTIONS = 3
_TERMS = re.compile(r"[A-Za-z][A-Za-z0-9.+#-]*|[가-힣]{2,}")
_CLAIM = re.compile(
    r"개선|최적화|구현|개발|구축|설계|운영|전환|리팩터링|"
    r"phát triển|cải thiện|tối ưu|triển khai|xây dựng|thiết kế|vận hành|chuyển đổi|tái cấu trúc|tự động hóa|"
    r"develop|improv|optim|migrat|built|design|implement|creat|architect|reduc|increas|launch|lead|led|manag|deploy|automat|scal",
    re.I,
)
_NUMBER = re.compile(r"\d+(?:\.\d+)?\s*(?:%|ms|초|건|배|TPS|QPS|명|s\b|sec|x\b|users?|requests?|req/s)", re.I)
_STOP = {
    "경험", "능력", "프로젝트", "관련", "실무", "활용", "개발", "기술", "직무", "업무", "역량", "우대", "필수",
    "experience", "ability", "project", "projects", "related", "practical", "work", "using", "skill", "skills", "role", "required", "preferred", "proficiency",
}
_URL = re.compile(r"(?:https?://|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|io|dev|net|kr)/\S*", re.IGNORECASE)
_MASK_TOKEN = re.compile(r"\[(?:NAME|EMAIL|PHONE|RRN|ADDRESS|DOB|URL)\]")


def _safe_output(
    question: str,
    reason: str,
    check_points: Sequence[str],
    blocklists: Sequence[Blocklist],
) -> bool:
    if not allowed(question, reason, check_points, blocklists):
        return False
    return not any(
        is_sensitive(part) or _URL.search(part) or _MASK_TOKEN.search(part)
        for part in (question, reason, *check_points)
    )


@dataclass(frozen=True)
class VerificationQuestion:
    question: str
    criterion_id: int
    criterion_name: str
    cv_quote: str
    reason: str
    check_points: tuple[str, ...]


class _LlmQuestion(BaseModel):
    question: str = Field(min_length=10, max_length=300)
    criterion_id: int
    cv_quote: str = Field(min_length=8, max_length=300)
    reason: str = Field(min_length=5, max_length=220)
    check_points: list[str] = Field(default_factory=list, max_length=3)


class _LlmResult(BaseModel):
    questions: list[_LlmQuestion] = Field(max_length=MAX_QUESTIONS)


def _terms(text: str) -> set[str]:
    return {x.lower() for x in _TERMS.findall(text) if len(x) >= 2 and x.lower() not in _STOP}


def evidence_candidates(masked_cv: str, criteria: Sequence[CriterionInfo]) -> list[tuple[CriterionInfo, str]]:
    """Only scrubbed CV claims, associated with a relevant evaluation criterion."""
    safe = clean_cv(masked_cv)
    if not safe:
        return []
    # clean_cv converts `<`/`>` to `‹`/`›`; recover the exact masked_cv line so `<`/`>` claims still match verbatim
    unescape = {escape_tags(line.strip()): line.strip() for line in (masked_cv or "").splitlines() if line.strip()}
    ranked: list[tuple[int, CriterionInfo, str]] = []
    for raw in safe.text.splitlines():
        cleaned = raw.strip()
        quote = unescape.get(cleaned, cleaned)
        if not 12 <= len(quote) <= 300 or not _CLAIM.search(quote):
            continue
        if quote not in masked_cv and not verify_quotes([quote], masked_cv):
            continue
        words = _terms(quote)
        for criterion in criteria:
            common = words & _terms(criterion.name + " " + criterion.description)
            if not common and criterion.category != "project":
                continue
            # A quantified result WITH explicit ownership is relatively well explained.
            if _NUMBER.search(quote) and re.search(
                r"직접|담당|제가|본인|trực tiếp|phụ trách|\b(?:i|led|owned|designed|built|implemented|developed|architected|tôi)\b", quote, re.I
            ):
                continue
            priority = len(common) * 10 + (5 if any(k in quote.lower() for k in _IMPROVED) else 0)
            ranked.append((priority, criterion, quote))
    ranked.sort(key=lambda x: -x[0])
    found: list[tuple[CriterionInfo, str]] = []
    seen: set[tuple[int, str]] = set()
    for _, c, quote in ranked:
        key = (c.id, quote)
        if key not in seen:
            found.append((c, quote))
            seen.add(key)
        if len(found) >= 8:
            break
    return found


_IMPROVED = ("개선", "최적화", "improv", "optim", "cải thiện", "tối ưu")
_PERFORMANCE = (*_IMPROVED, "성능", "perform", "latenc", "throughput", "reduc", "faster", "hiệu năng", "giảm")
# Rules-mode questions in the job's language (D119)
TEXTS = {
    "perf_question": {
        "en": "For {name}, how did you measure performance before and after optimization, and which part did you modify directly?",
        "ko": "{name}와(과) 관련해 최적화 전후의 성능을 어떻게 측정했고, 어느 부분을 직접 수정했나요?",
        "vi": "Với {name}, bạn đã đo hiệu năng trước và sau khi tối ưu như thế nào, và bạn đã trực tiếp sửa phần nào?",
    },
    "perf_reason": {
        "en": "Measurement metrics and your individual contribution need clarification.",
        "ko": "측정 지표와 개인 기여도에 대한 확인이 필요합니다.",
        "vi": "Cần làm rõ chỉ số đo lường và đóng góp cá nhân.",
    },
    "perf_check_1": {"en": "Baseline and post-change metrics/tools", "ko": "변경 전후 지표와 측정 도구", "vi": "Chỉ số/công cụ đo trước và sau thay đổi"},
    "perf_check_2": {"en": "Code changes you directly made", "ko": "직접 수정한 코드", "vi": "Các thay đổi mã do ứng viên trực tiếp thực hiện"},
    "perf_check_3": {"en": "How the improvement was verified", "ko": "개선 효과를 검증한 방법", "vi": "Cách xác minh mức cải thiện"},
    "own_question": {
        "en": "In your work related to {name}, which parts did you own and how did you implement them?",
        "ko": "{name}와(과) 관련된 업무에서 어떤 부분을 맡았고, 어떻게 구현했나요?",
        "vi": "Trong công việc liên quan đến {name}, bạn phụ trách những phần nào và đã triển khai chúng như thế nào?",
    },
    "own_reason": {
        "en": "Individual ownership and implementation details are unclear from the CV alone.",
        "ko": "CV만으로는 개인의 담당 범위와 구현 내용이 분명하지 않습니다.",
        "vi": "Chỉ dựa vào CV thì chưa rõ phạm vi phụ trách và chi tiết triển khai của cá nhân.",
    },
    "own_check_1": {"en": "Scope of your personal ownership", "ko": "개인이 맡은 범위", "vi": "Phạm vi phụ trách của cá nhân"},
    "own_check_2": {"en": "Implementation and testing steps", "ko": "구현과 테스트 과정", "vi": "Các bước triển khai và kiểm thử"},
    "own_check_3": {"en": "Challenges and resolution rationale", "ko": "어려웠던 점과 해결 근거", "vi": "Khó khăn và lý do chọn cách giải quyết"},
}


def _rules(items: list[tuple[CriterionInfo, str]], language: str = DEFAULT_LANGUAGE) -> list[VerificationQuestion]:
    questions: list[VerificationQuestion] = []
    seen_questions: set[str] = set()
    seen_quotes: set[str] = set()
    for criterion, quote in items:
        kind = "perf" if any(word in quote.lower() for word in _PERFORMANCE) else "own"
        question = say(TEXTS[f"{kind}_question"], language, name=criterion.name)
        reason = say(TEXTS[f"{kind}_reason"], language)
        checks = tuple(say(TEXTS[f"{kind}_check_{i}"], language) for i in (1, 2, 3))
        if question in seen_questions or quote in seen_quotes:
            continue
        seen_questions.add(question)
        seen_quotes.add(quote)
        questions.append(VerificationQuestion(question, criterion.id, criterion.name, quote, reason, checks))
        if len(questions) >= MAX_QUESTIONS:
            break
    return questions


def _prepare_prompt(
    job_title: str,
    job_description: str,
    criteria: Sequence[CriterionInfo],
    candidates: list[tuple[CriterionInfo, str]],
    language: str = DEFAULT_LANGUAGE,
) -> tuple[str, str]:
    system = prompt("cv_verification.md", language)
    criteria_lines = "\n".join(
        f"{c.id} | {escape_tags(c.name)} | {c.category} | {escape_tags(c.description)}"
        for c in criteria
    )
    excerpts = "\n".join(
        f"{c.id} | {escape_tags(c.name)} | {escape_tags(c.description)} | {escape_tags(quote)}"
        for c, quote in candidates
    )
    user_prompt = (
        f"<job_title>{escape_tags(job_title)}</job_title>\n"
        f"<jd>\n{escape_tags(job_description[:4000])}\n</jd>\n"
        f"<criteria>\n{criteria_lines}\n</criteria>\n"
        f"Verified CV quotes:\n<cv_quotes>\n{excerpts}\n</cv_quotes>"
    )
    return system, user_prompt


def _validate_questions(
    output: _LlmResult,
    masked_cv: str,
    criteria: Sequence[CriterionInfo],
    candidates: list[tuple[CriterionInfo, str]],
    blocklists: Sequence[Blocklist],
) -> list[VerificationQuestion]:
    quote_set = {quote for _, quote in candidates}
    escaped_to_quote = {escape_tags(quote): quote for quote in quote_set}
    valid_criteria = {c.id: c for c in criteria}
    valid: list[VerificationQuestion] = []
    seen_questions: set[str] = set()
    returned = kept = 0
    for q in output.questions:
        criterion = valid_criteria.get(q.criterion_id)
        quote = escaped_to_quote.get(q.cv_quote, q.cv_quote)
        returned += 1
        if criterion is None or quote not in quote_set:
            continue
        if not verify_quotes([quote], masked_cv):
            continue
        kept += 1
        if q.question in seen_questions or not _safe_output(q.question, q.reason, q.check_points, blocklists):
            continue
        seen_questions.add(q.question)
        valid.append(
            VerificationQuestion(q.question, criterion.id, criterion.name, quote, q.reason, tuple(q.check_points))
        )
    telemetry.quotes("verification", returned, kept)
    return valid


def generate_questions(
    job_title: str,
    job_description: str,
    criteria: Sequence[CriterionInfo],
    masked_cv: str,
    blocklists: Sequence[Blocklist],
    llm: LLMClient | None,
    language: str = DEFAULT_LANGUAGE,
) -> tuple[list[VerificationQuestion], str]:
    candidates = evidence_candidates(masked_cv, criteria)
    if not candidates:
        return [], "rules"
    if llm is not None:
        system, user_prompt = _prepare_prompt(job_title, job_description, criteria, candidates, language)
        try:
            output = llm.complete_json(system, user_prompt, _LlmResult, max_tokens=1500)
            if not written_in([" ".join([q.question, q.reason, *q.check_points]) for q in output.questions], language):
                raise LLMError("wrong_language")
            valid = _validate_questions(output, masked_cv, criteria, candidates, blocklists)
            if valid:
                return valid[:MAX_QUESTIONS], f"llm:{llm.model}"
            telemetry.fallback("verification", "unusable_output")
        except LLMError:
            # Never log the model response, quoted CV text, or other applicant data.
            log.warning("Recruiter question generation failed; falling back to rules")
            telemetry.fallback("verification", "llm_error")
    return [
        q
        for q in _rules(candidates, language)
        if _safe_output(q.question, q.reason, q.check_points, blocklists)
    ][:MAX_QUESTIONS], "rules"



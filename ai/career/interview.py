"""Interview practice questions for one job (docs/DECISIONS.md D21). LLM when configured, templates otherwise.

The LLM sees the JD, the criteria (no weights) and up to 4 excerpts of the masked CV. Its output is checked:
`criterion_id` must be a criterion of the job (else null), `cv_quote` must be in the masked CV
(`verify_quotes`, else null), URLs are stripped. Every question — LLM or template — must pass the criteria
guardrail (data/blocklist.yaml) and then the interview blocklist (data/interview_blocklist.yaml, written for
questions: marriage, children, dating, religion, age, appearance, origin, family, politics, health), checked
on the question, its intent and its tips; a hit drops the question. Fewer than MIN_QUESTIONS left → the template.
"""
import logging
import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from ai.embedding.model import Embedder
from ai.guardrails.blocklist import Blocklist
from ai.guardrails.criteria import check_criterion
from ai.guardrails.cv_clean import clean_cv, escape_tags, unescape_quote
from ai.guardrails.evidence import verify_quotes
from ai.llm import telemetry
from ai.llm.client import LLMClient, LLMError
from ai.lang import DEFAULT_LANGUAGE, written_in
from ai.parsing.extract import prompt
from ai.scoring.retrieval import cv_chunks, retrieve

log = logging.getLogger(__name__)

MIN_QUESTIONS, MAX_QUESTIONS, MAX_BANK_QUESTIONS, MAX_EXCERPTS = 3, 10, 45, 4
DEPTHS: tuple[int, ...] = (1, 2, 3)
Depth = Literal[1, 2, 3]
Kind = Literal["technical", "experience", "behavioral"]
_URL = re.compile(r"(?:https?://|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|io|dev|net|kr)/\S*", re.IGNORECASE)


@dataclass(frozen=True)
class CriterionInfo:
    id: int
    name: str
    category: str
    description: str = ""


@dataclass(frozen=True)
class Question:
    question: str
    criterion_id: int | None
    criterion_name: str | None
    kind: str
    intent: str
    answer_tips: tuple[str, ...]
    cv_quote: str | None = None
    depth: int | None = None


class _LlmQuestion(BaseModel):
    question: str = Field(max_length=300)
    criterion_id: int | None = None
    kind: Kind
    intent: str = Field(max_length=200)
    answer_tips: list[str] = Field(default_factory=list, max_length=3)
    cv_quote: str | None = Field(None, max_length=300)
    depth: Depth | None = None

    @field_validator("depth", mode="before")
    @classmethod
    def _coerce_depth(cls, value: object) -> int | None:
        # Coerce invalid model depths to None so validation can keep the question or fill missing depths from templates.
        return value if type(value) is int and value in DEPTHS else None


class InterviewLlmOut(BaseModel):
    questions: list[_LlmQuestion] = Field(max_length=MAX_BANK_QUESTIONS)


def _clean(text: str, limit: int) -> str:
    return " ".join(_URL.sub("", text).split())[:limit]


# ── Template (AI_MODE=rules) ──
# One bank per language (D119); every language has the same keys, depths and placeholders (ai/tests/test_lang.py).

_TIPS_EXPERIENCE = {
    "en": ("Describe the situation and your role first", "Explain the challenges and how you resolved them step by step", "Close with measurable results and lessons learned"),
    "ko": ("먼저 상황과 본인의 역할을 설명하세요", "어려웠던 점과 해결 과정을 단계별로 설명하세요", "측정 가능한 성과와 배운 점으로 마무리하세요"),
    "vi": ("Trước tiên hãy mô tả bối cảnh và vai trò của bạn", "Giải thích các khó khăn và cách bạn giải quyết từng bước", "Kết thúc bằng kết quả đo lường được và bài học rút ra"),
}
_TIPS_BY_DEPTH: dict[str, dict[tuple[str, int], tuple[str, ...]]] = {
    "en": {
        ("technical", 1): ("Define the core concept clearly first", "Explain why it is needed and its main benefits", "Include one brief usage example"),
        ("technical", 2): ("Share a concrete example from production or a project", "Explain problems you encountered and how you fixed them", "Mention the outcome or key caveats"),
        ("technical", 3): ("Compare architectural trade-offs and design choices", "Discuss troubleshooting or scalability considerations", "Explain why you chose it over alternatives"),
        ("other", 1): ("State the core context and why it matters first", "Summarize your principles or perspective concisely", "Connect it to a brief relevant experience"),
        ("other", 2): _TIPS_EXPERIENCE["en"],
        ("other", 3): ("Explain the options and trade-offs you weighed", "Walk through the root cause and resolution steps concretely", "Close with how you prevented recurrence or improved the process"),
    },
    "ko": {
        ("technical", 1): ("핵심 개념을 먼저 명확히 정의하세요", "왜 필요한지와 주요 장점을 설명하세요", "간단한 사용 예시를 하나 덧붙이세요"),
        ("technical", 2): ("실무나 프로젝트의 구체적인 사례를 공유하세요", "겪었던 문제와 해결 방법을 설명하세요", "결과나 주의할 점을 언급하세요"),
        ("technical", 3): ("아키텍처의 트레이드오프와 설계 선택을 비교하세요", "문제 해결이나 확장성 측면의 고려 사항을 이야기하세요", "대안 대신 그것을 선택한 이유를 설명하세요"),
        ("other", 1): ("핵심 맥락과 그것이 중요한 이유를 먼저 말하세요", "본인의 원칙이나 관점을 간결하게 요약하세요", "관련된 짧은 경험과 연결하세요"),
        ("other", 2): _TIPS_EXPERIENCE["ko"],
        ("other", 3): ("검토했던 선택지와 트레이드오프를 설명하세요", "근본 원인과 해결 단계를 구체적으로 설명하세요", "재발을 막거나 프로세스를 개선한 방법으로 마무리하세요"),
    },
    "vi": {
        ("technical", 1): ("Trước tiên hãy định nghĩa rõ khái niệm cốt lõi", "Giải thích vì sao cần nó và các lợi ích chính", "Kèm một ví dụ sử dụng ngắn"),
        ("technical", 2): ("Chia sẻ một ví dụ cụ thể từ công việc thực tế hoặc dự án", "Giải thích các vấn đề bạn gặp và cách bạn khắc phục", "Nêu kết quả hoặc những lưu ý quan trọng"),
        ("technical", 3): ("So sánh các đánh đổi kiến trúc và lựa chọn thiết kế", "Trình bày các cân nhắc về xử lý sự cố hoặc khả năng mở rộng", "Giải thích vì sao bạn chọn nó thay vì các phương án khác"),
        ("other", 1): ("Trước tiên hãy nêu bối cảnh cốt lõi và vì sao nó quan trọng", "Tóm tắt ngắn gọn nguyên tắc hoặc quan điểm của bạn", "Liên hệ với một trải nghiệm liên quan ngắn"),
        ("other", 2): _TIPS_EXPERIENCE["vi"],
        ("other", 3): ("Giải thích các phương án và đánh đổi bạn đã cân nhắc", "Trình bày cụ thể nguyên nhân gốc và các bước giải quyết", "Kết thúc bằng cách bạn ngăn tái diễn hoặc cải thiện quy trình"),
    },
}
# Kind per category and depth; the same in every language.
_KINDS: dict[str, Kind] = {"skill": "technical", "experience": "experience", "project": "experience", "certificate": "technical", "education": "experience", "other": "behavioral"}
_BY_CATEGORY: dict[str, dict[str, dict[int, tuple[str, str]]]] = {
    # language: {category: {depth: (question template, intent template)}}
    "en": {
        "skill": {
            1: ("What is the core concept of {name}, and why is it used?", "Check understanding of core {name} concepts and purpose"),
            2: ("Can you share a concrete example of how you used {name} in work or a project?", "Check hands-on experience and understanding of {name}"),
            3: ("What trade-offs, performance or scalability challenges, and alternatives do you consider when adopting or designing with {name}?", "Check advanced design, troubleshooting, and trade-off reasoning for {name}"),
        },
        "experience": {
            1: ("Why is competency in '{name}' important in day-to-day engineering work?", "Check foundational understanding and awareness of '{name}'"),
            2: ("Tell me about the experience in your career most relevant to '{name}'.", "Check depth of relevant work experience"),
            3: ("Describe a complex issue or incident in '{name}' where you diagnosed the root cause and improved the system or process.", "Check advanced problem-solving, trade-offs, and improvement ownership"),
        },
        "project": {
            1: ("What do you consider the most important principle when working on a project like '{name}'?", "Check baseline project understanding and approach for '{name}'"),
            2: ("Describe your role and measurable outcomes in a project related to '{name}'.", "Check project execution and individual contribution"),
            3: ("In a project related to '{name}', tell me about a key architecture trade-off, bottleneck fix, or scaling improvement you made.", "Check project design trade-offs, troubleshooting, and scaling depth"),
        },
        "certificate": {
            1: ("What are the core areas covered by {name}, and why do they matter for this role?", "Check understanding of {name} core concepts and job relevance"),
            2: ("How can you apply what you studied for {name} to daily work in this role?", "Check practical application of certification knowledge"),
            3: ("How would you use the principles from {name} in system design, troubleshooting, or evaluating alternatives?", "Check advanced design and problem-solving application of credential knowledge"),
        },
        "education": {
            1: ("Which foundational concepts from your major connect most closely to this role, and why?", "Check foundational academic knowledge and job relevance"),
            2: ("What part of your academic coursework has been most useful in practice?", "Check connection between academic study and practical work"),
            3: ("Have you applied principles from your major to analyze a design limitation, compare alternatives, and solve a real problem?", "Check advanced application, analysis, and trade-off thinking from coursework"),
        },
        "other": {
            1: ("Why do you think '{name}' is important for a team and its day-to-day work?", "Check baseline understanding of why '{name}' matters"),
            2: ("Tell me about an experience where you demonstrated '{name}'.", "Check attitude and past experience related to '{name}'"),
            3: ("Tell me about a time '{name}' involved competing priorities or technical disagreement, and how you navigated the trade-offs.", "Check complex judgment and conflict/problem resolution around '{name}'"),
        },
    },
    "ko": {
        "skill": {
            1: ("{name}의 핵심 개념은 무엇이며, 왜 사용하나요?", "{name}의 핵심 개념과 목적에 대한 이해 확인"),
            2: ("업무나 프로젝트에서 {name}을(를) 사용한 구체적인 사례를 말씀해 주시겠어요?", "{name}에 대한 실무 경험과 이해 확인"),
            3: ("{name}을(를) 도입하거나 설계할 때 어떤 트레이드오프, 성능·확장성 문제, 대안을 고려하나요?", "{name}에 대한 고급 설계, 문제 해결, 트레이드오프 판단 확인"),
        },
        "experience": {
            1: ("일상적인 엔지니어링 업무에서 '{name}' 역량이 왜 중요하다고 생각하나요?", "'{name}'에 대한 기본 이해와 인식 확인"),
            2: ("경력 중 '{name}'과(와) 가장 관련 있는 경험을 말씀해 주세요.", "관련 업무 경험의 깊이 확인"),
            3: ("'{name}' 분야에서 근본 원인을 진단하고 시스템이나 프로세스를 개선했던 복잡한 문제나 장애를 설명해 주세요.", "고급 문제 해결, 트레이드오프, 개선 주도성 확인"),
        },
        "project": {
            1: ("'{name}' 같은 프로젝트를 진행할 때 가장 중요한 원칙은 무엇이라고 생각하나요?", "'{name}'에 대한 기초적인 프로젝트 이해와 접근 방식 확인"),
            2: ("'{name}' 관련 프로젝트에서 맡은 역할과 측정 가능한 성과를 설명해 주세요.", "프로젝트 수행 능력과 개인 기여도 확인"),
            3: ("'{name}' 관련 프로젝트에서 내렸던 핵심 아키텍처 트레이드오프, 병목 해결, 확장성 개선 사례를 말씀해 주세요.", "프로젝트 설계 트레이드오프, 문제 해결, 확장성에 대한 깊이 확인"),
        },
        "certificate": {
            1: ("{name}이(가) 다루는 핵심 영역은 무엇이며, 이 직무에 왜 중요한가요?", "{name}의 핵심 개념과 직무 관련성에 대한 이해 확인"),
            2: ("{name}을(를) 준비하며 공부한 내용을 이 직무의 일상 업무에 어떻게 적용할 수 있나요?", "자격증 지식의 실무 적용 능력 확인"),
            3: ("{name}의 원칙을 시스템 설계, 문제 해결, 대안 평가에 어떻게 활용하겠습니까?", "자격 지식을 고급 설계와 문제 해결에 적용하는 능력 확인"),
        },
        "education": {
            1: ("전공에서 배운 기초 개념 중 이 직무와 가장 밀접하게 연결되는 것은 무엇이며, 그 이유는 무엇인가요?", "기초 학문 지식과 직무 관련성 확인"),
            2: ("학교에서 들은 수업 중 실무에서 가장 유용했던 부분은 무엇인가요?", "학업과 실무의 연결 확인"),
            3: ("전공의 원리를 적용해 설계상의 한계를 분석하고, 대안을 비교하고, 실제 문제를 해결한 적이 있나요?", "학업 지식의 고급 적용, 분석, 트레이드오프 사고 확인"),
        },
        "other": {
            1: ("'{name}'이(가) 팀과 일상 업무에 왜 중요하다고 생각하나요?", "'{name}'이(가) 중요한 이유에 대한 기본 이해 확인"),
            2: ("'{name}'을(를) 발휘했던 경험을 말씀해 주세요.", "'{name}'과(와) 관련된 태도와 과거 경험 확인"),
            3: ("'{name}'과(와) 관련해 우선순위가 충돌하거나 기술적 의견이 엇갈렸던 때와, 그 트레이드오프를 어떻게 풀어 갔는지 말씀해 주세요.", "'{name}'을(를) 둘러싼 복합적인 판단과 갈등·문제 해결 능력 확인"),
        },
    },
    "vi": {
        "skill": {
            1: ("Khái niệm cốt lõi của {name} là gì, và vì sao nó được dùng?", "Kiểm tra hiểu biết về khái niệm cốt lõi và mục đích của {name}"),
            2: ("Bạn có thể chia sẻ một ví dụ cụ thể về cách bạn đã dùng {name} trong công việc hoặc dự án không?", "Kiểm tra kinh nghiệm thực tế và hiểu biết về {name}"),
            3: ("Khi áp dụng hoặc thiết kế với {name}, bạn cân nhắc những đánh đổi, thách thức về hiệu năng hay khả năng mở rộng, và phương án thay thế nào?", "Kiểm tra khả năng thiết kế nâng cao, xử lý sự cố và lập luận về đánh đổi với {name}"),
        },
        "experience": {
            1: ("Vì sao năng lực '{name}' quan trọng trong công việc kỹ thuật hằng ngày?", "Kiểm tra hiểu biết nền tảng và nhận thức về '{name}'"),
            2: ("Hãy kể về trải nghiệm trong sự nghiệp của bạn liên quan nhất đến '{name}'.", "Kiểm tra chiều sâu kinh nghiệm làm việc liên quan"),
            3: ("Hãy mô tả một vấn đề hoặc sự cố phức tạp trong '{name}' mà bạn đã tìm ra nguyên nhân gốc và cải thiện hệ thống hoặc quy trình.", "Kiểm tra khả năng giải quyết vấn đề nâng cao, cân nhắc đánh đổi và chủ động cải tiến"),
        },
        "project": {
            1: ("Theo bạn, nguyên tắc quan trọng nhất khi làm một dự án như '{name}' là gì?", "Kiểm tra hiểu biết cơ bản và cách tiếp cận dự án đối với '{name}'"),
            2: ("Hãy mô tả vai trò của bạn và kết quả đo lường được trong một dự án liên quan đến '{name}'.", "Kiểm tra khả năng thực hiện dự án và đóng góp cá nhân"),
            3: ("Trong một dự án liên quan đến '{name}', hãy kể về một đánh đổi kiến trúc quan trọng, cách xử lý điểm nghẽn hoặc cải thiện khả năng mở rộng mà bạn đã thực hiện.", "Kiểm tra chiều sâu về đánh đổi thiết kế, xử lý sự cố và mở rộng trong dự án"),
        },
        "certificate": {
            1: ("{name} bao gồm những mảng cốt lõi nào, và vì sao chúng quan trọng với vị trí này?", "Kiểm tra hiểu biết về khái niệm cốt lõi của {name} và mức liên quan đến công việc"),
            2: ("Bạn có thể áp dụng những gì đã học cho {name} vào công việc hằng ngày ở vị trí này như thế nào?", "Kiểm tra khả năng áp dụng kiến thức chứng chỉ vào thực tế"),
            3: ("Bạn sẽ dùng các nguyên tắc của {name} như thế nào trong thiết kế hệ thống, xử lý sự cố hoặc đánh giá phương án thay thế?", "Kiểm tra khả năng áp dụng kiến thức chứng chỉ vào thiết kế và giải quyết vấn đề nâng cao"),
        },
        "education": {
            1: ("Những khái niệm nền tảng nào trong chuyên ngành của bạn gắn bó nhất với vị trí này, và vì sao?", "Kiểm tra kiến thức học thuật nền tảng và mức liên quan đến công việc"),
            2: ("Phần nào trong chương trình học của bạn hữu ích nhất trong thực tế?", "Kiểm tra mối liên hệ giữa việc học và công việc thực tế"),
            3: ("Bạn đã bao giờ áp dụng nguyên lý từ chuyên ngành để phân tích một giới hạn thiết kế, so sánh các phương án và giải quyết một vấn đề thực tế chưa?", "Kiểm tra khả năng áp dụng nâng cao, phân tích và tư duy đánh đổi từ kiến thức đã học"),
        },
        "other": {
            1: ("Vì sao bạn nghĩ '{name}' quan trọng với một nhóm và công việc hằng ngày?", "Kiểm tra hiểu biết cơ bản về lý do '{name}' quan trọng"),
            2: ("Hãy kể về một trải nghiệm mà bạn đã thể hiện '{name}'.", "Kiểm tra thái độ và trải nghiệm trước đây liên quan đến '{name}'"),
            3: ("Hãy kể về một lần '{name}' liên quan đến các ưu tiên xung đột hoặc bất đồng kỹ thuật, và cách bạn xử lý các đánh đổi đó.", "Kiểm tra khả năng phán đoán phức tạp và giải quyết xung đột/vấn đề liên quan đến '{name}'"),
        },
    },
}
_GENERAL: dict[str, tuple[Question, ...]] = {
    "en": (
        Question("What drew you to this company and role?", None, None, "behavioral", "Check motivation and understanding of the role",
                 ("Highlight specific aspects of the company and role", "Connect them to your own background")),
        Question("Tell me about a time your team disagreed on an approach and how you resolved it.", None, None, "behavioral", "Check collaboration and communication style",
                 _TIPS_EXPERIENCE["en"]),
        Question("Tell me about a technology you learned recently and how you studied it.", None, None, "behavioral", "Check learning mindset and growth potential",
                 ("Explain what you learned and why", "Show how you put it into practice")),
    ),
    "ko": (
        Question("이 회사와 직무에 지원하게 된 계기는 무엇인가요?", None, None, "behavioral", "지원 동기와 직무 이해도 확인",
                 ("회사와 직무의 구체적인 면을 짚어 주세요", "본인의 배경과 연결하세요")),
        Question("팀에서 접근 방식에 대한 의견이 엇갈렸을 때 어떻게 해결했는지 말씀해 주세요.", None, None, "behavioral", "협업과 소통 방식 확인",
                 _TIPS_EXPERIENCE["ko"]),
        Question("최근에 배운 기술과 그것을 어떻게 공부했는지 말씀해 주세요.", None, None, "behavioral", "학습 태도와 성장 가능성 확인",
                 ("무엇을, 왜 배웠는지 설명하세요", "그것을 실제로 어떻게 적용했는지 보여 주세요")),
    ),
    "vi": (
        Question("Điều gì khiến bạn quan tâm đến công ty và vị trí này?", None, None, "behavioral", "Kiểm tra động lực và hiểu biết về vị trí",
                 ("Nêu những điểm cụ thể của công ty và vị trí", "Liên hệ với nền tảng của bản thân")),
        Question("Hãy kể về một lần nhóm bạn bất đồng về cách tiếp cận và bạn đã giải quyết như thế nào.", None, None, "behavioral", "Kiểm tra cách hợp tác và giao tiếp",
                 _TIPS_EXPERIENCE["vi"]),
        Question("Hãy kể về một công nghệ bạn mới học gần đây và cách bạn đã học nó.", None, None, "behavioral", "Kiểm tra tinh thần học hỏi và tiềm năng phát triển",
                 ("Giải thích bạn đã học gì và vì sao", "Cho thấy bạn đã áp dụng nó vào thực tế như thế nào")),
    ),
}


def _bank(language: str) -> str:
    return language if language in _BY_CATEGORY else DEFAULT_LANGUAGE


def _template_question(c: CriterionInfo, depth: int, language: str = DEFAULT_LANGUAGE) -> Question:
    lang = _bank(language)
    category = c.category if c.category in _KINDS else "other"
    template, intent = _BY_CATEGORY[lang][category][depth]
    kind = _KINDS[category]
    tips = _TIPS_BY_DEPTH[lang][("technical" if kind == "technical" else "other", depth)]
    return Question(template.format(name=c.name), c.id, c.name, kind, intent.format(name=c.name), tips, depth=depth)


def allowed(question: str, intent: str, tips: Sequence[str], blocklists: Sequence[Blocklist]) -> bool:
    """False when any blocklist matches the question, its intent or a tip."""
    detail = " ".join([intent, *tips])
    return all(check_criterion(question, detail, bl).allowed for bl in blocklists)


def _log_dropped(reason: str, source: str, criterion_id: int | None) -> None:
    """What may be logged about a question that was dropped: why, where it came from and which criterion it was for (a number of the
    job's own criteria). Never its text, which can quote the CV (D65)."""
    log.info("interview question dropped: reason=%s source=%s criterion_id=%s", reason, source, criterion_id)


def screen(questions: list[Question], blocklists: Sequence[Blocklist]) -> list[Question]:
    kept = [q for q in questions if allowed(q.question, q.intent, q.answer_tips, blocklists)]
    for q in questions:
        if q not in kept:
            _log_dropped("blocklist", "template", q.criterion_id)
    return kept


def interview_rules(
    criteria: list[CriterionInfo],
    blocklists: Sequence[Blocklist] = (),
    *,
    depths: Sequence[int] = DEPTHS,
    max_questions: int = MAX_BANK_QUESTIONS,
    language: str = DEFAULT_LANGUAGE,
) -> list[Question]:
    """Template questions in `language`, screened like LLM ones (a criterion name could carry a blocked word)."""
    out = [_template_question(c, d, language) for c in criteria for d in depths]
    seen, unique = set(), []
    for q in [*out, *_GENERAL[_bank(language)]]:  # education/experience templates do not depend on the name: keep one each
        if q.question not in seen:
            seen.add(q.question)
            unique.append(q)
    return screen(unique, blocklists)[:max_questions]


# ── LLM ──


def cv_excerpts(masked_text: str, query: str, embedder: Embedder) -> list[str]:
    """Up to MAX_EXCERPTS chunks of the cleaned masked CV most relevant to the job."""
    cleaned = clean_cv(masked_text)
    if not cleaned:
        return []
    passages = retrieve(query, cv_chunks(cleaned.text), embedder, k=MAX_EXCERPTS, prefer=("project", "experience"))
    return [p.chunk.text for p in passages]


def _llm_input(job_title: str, job_text: str, criteria: list[CriterionInfo], excerpts: list[str]) -> str:
    lines = [f"{c.id} | {escape_tags(c.name)} | {c.category} | {escape_tags(c.description)}" for c in criteria]
    parts = ["<job>", escape_tags(job_title), escape_tags(job_text), "</job>", "<criteria>", *lines, "</criteria>"]
    parts += ["<cv_excerpts>", "\n---\n".join(escape_tags(e) for e in excerpts), "</cv_excerpts>"]
    return "\n".join(parts)


def _select_single_per_criterion(questions: list[Question], preferred_depth: int, limit: int) -> list[Question]:
    """Keep at most one question per criterion (preferring `preferred_depth`, then untagged/nearest) plus general questions."""
    rank = {preferred_depth: 0, None: 1}
    for idx, d in enumerate((2, 1, 3), start=2):
        rank.setdefault(d, idx)
    by_cid: dict[int, list[Question]] = {}
    order: list[int | None] = []
    general: list[Question] = []
    for q in questions:
        if q.criterion_id is None:
            general.append(q)
        else:
            if q.criterion_id not in by_cid:
                order.append(q.criterion_id)
            by_cid.setdefault(q.criterion_id, []).append(q)
    selected: list[Question] = []
    for cid in order:
        best = min(by_cid[cid], key=lambda item: rank.get(item.depth, 99))
        selected.append(best)
    selected.extend(general)
    if len(selected) < MIN_QUESTIONS:
        picked = set(id(q) for q in selected)
        for q in questions:
            if id(q) not in picked:
                selected.append(q)
                if len(selected) >= MIN_QUESTIONS:
                    break
    return selected[:limit]


def _finalize_interview(
    out: InterviewLlmOut,
    criteria: list[CriterionInfo],
    masked_text: str,
    blocklists: Sequence[Blocklist],
    *,
    depths: Sequence[int] = DEPTHS,
    fill_missing: bool = True,
    max_questions: int = MAX_BANK_QUESTIONS,
    single_depth: int | None = None,
    language: str = DEFAULT_LANGUAGE,
) -> list[Question]:
    names = {c.id: c.name for c in criteria}
    kept, seen = [], set()
    returned = kept_quotes = 0
    for q in out.questions:
        text = _clean(q.question, 300)
        if not text or text in seen:
            continue
        intent = _clean(q.intent, 200)
        tips = tuple(t for t in (_clean(x, 150) for x in q.answer_tips) if t)
        cid = q.criterion_id if q.criterion_id in names else None
        # Questions about protected attributes (age, family, origin, …) are dropped
        if not allowed(text, intent, tips, blocklists):
            _log_dropped("blocklist", "llm", cid)
            continue
        depth = q.depth if cid is not None and type(q.depth) is int and q.depth in DEPTHS else None
        raw_quote = unescape_quote(q.cv_quote, masked_text) if q.cv_quote else None
        verified = verify_quotes([raw_quote], masked_text) if raw_quote else []
        returned, kept_quotes = returned + bool(raw_quote), kept_quotes + bool(verified)
        seen.add(text)
        kept.append(Question(text, cid, names.get(cid), q.kind, intent, tips, verified[0] if verified else None, depth))
    telemetry.quotes("interview_questions", returned, kept_quotes)
    if len(kept) < MIN_QUESTIONS:
        raise LLMError(f"interview: only {len(kept)} usable questions")
    if fill_missing:
        covered = {(q.criterion_id, q.depth) for q in kept if q.criterion_id is not None and q.depth is not None}
        for c in criteria:
            for d in depths:
                if (c.id, d) in covered:
                    continue
                tq = _template_question(c, d, language)
                if tq.question in seen:
                    continue
                if not allowed(tq.question, tq.intent, tq.answer_tips, blocklists):
                    _log_dropped("blocklist", "template", c.id)
                    continue
                seen.add(tq.question)
                kept.append(tq)
                covered.add((c.id, d))
    if single_depth is not None:
        return _select_single_per_criterion(kept, single_depth, max_questions)
    return kept[:max_questions]


def interview_llm(
    job_title: str,
    job_text: str,
    criteria: list[CriterionInfo],
    excerpts: list[str],
    masked_text: str,
    blocklists: Sequence[Blocklist],
    llm: LLMClient,
    *,
    depths: Sequence[int] = DEPTHS,
    fill_missing: bool = True,
    max_questions: int = MAX_BANK_QUESTIONS,
    single_depth: int | None = None,
    language: str = DEFAULT_LANGUAGE,
) -> list[Question]:
    """Validated LLM questions in `language`. Raises LLMError when fewer than MIN_QUESTIONS survive the checks."""
    system = prompt("interview_questions.md", language)
    out = llm.complete_json(system, _llm_input(job_title, job_text, criteria, excerpts), InterviewLlmOut, max_tokens=8000)
    if not written_in([" ".join([q.question, q.intent, *q.answer_tips]) for q in out.questions], language):
        raise LLMError("wrong_language")
    return _finalize_interview(
        out,
        criteria,
        masked_text,
        blocklists,
        depths=depths,
        fill_missing=fill_missing,
        max_questions=max_questions,
        single_depth=single_depth,
        language=language,
    )


def make_questions(
    job_title: str,
    job_text: str,
    criteria: list[CriterionInfo],
    masked_text: str,
    embedder: Embedder,
    blocklists: Sequence[Blocklist],
    llm: LLMClient | None,
    *,
    depths: Sequence[int] = DEPTHS,
    fill_missing: bool = True,
    max_questions: int = MAX_BANK_QUESTIONS,
    single_depth: int | None = None,
    language: str = DEFAULT_LANGUAGE,
) -> tuple[list[Question], str]:
    """`blocklists`: the criteria guardrail first, then the interview blocklist.
    (questions, method); method is "llm:<model>" or "rules". LLM failures fall back to the template."""
    if llm is not None:
        query = " ".join([job_title, *(c.name for c in criteria)])
        try:
            excerpts = cv_excerpts(masked_text, query, embedder)
            return (
                interview_llm(
                    job_title,
                    job_text,
                    criteria,
                    excerpts,
                    masked_text,
                    blocklists,
                    llm,
                    depths=depths,
                    fill_missing=fill_missing,
                    max_questions=max_questions,
                    single_depth=single_depth,
                    language=language,
                ),
                f"llm:{llm.model}",
            )
        except LLMError as e:
            # The type only: the message of an LLM error can quote the model's output, which can quote CV lines (D65)
            log.warning("interview questions by LLM failed, using the template: %s", type(e).__name__)
            telemetry.fallback("interview_questions", "llm_error")
    rule_depths = (single_depth,) if single_depth is not None else depths
    return interview_rules(criteria, blocklists, depths=rule_depths, max_questions=max_questions, language=language), "rules"



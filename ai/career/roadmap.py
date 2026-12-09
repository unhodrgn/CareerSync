"""Skill roadmap for one job: one step per gap. LLM text when configured, a template otherwise.

The LLM writes only `goal` and `activities` for gaps computed in code; steps for any other skill are
dropped, URLs are stripped, and resources come only from data/learning_resources.yaml (D21).
"""
import logging
import re
from dataclasses import dataclass, field

from pydantic import BaseModel, Field

from ai.career.gaps import Gap
from ai.career.resources import Resource, Resources
from ai.guardrails.cv_clean import escape_tags
from ai.llm import telemetry
from ai.llm.client import LLMClient, LLMError
from ai.lang import DEFAULT_LANGUAGE, say, written_in
from ai.parsing.extract import prompt

log = logging.getLogger(__name__)

MAX_STEPS = 6
# Links the model might add anyway: a scheme or www, or a domain followed by a path ("Node.js" stays)
_URL = re.compile(r"(?:https?://|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|io|dev|net|kr)/\S*", re.IGNORECASE)


@dataclass(frozen=True)
class Step:
    order: int
    skill: str
    kind: str
    goal: str
    activities: tuple[str, ...]
    resources: tuple[Resource, ...] = field(default=())


class _LlmStep(BaseModel):
    skill: str = Field(max_length=100)
    goal: str = Field(max_length=300)
    activities: list[str] = Field(min_length=1, max_length=4)


class RoadmapLlmOut(BaseModel):
    steps: list[_LlmStep] = Field(max_length=MAX_STEPS)


# The template steps, in the seeker's language (D119)
TEXTS = {
    "certificate_goal": {"en": "Earn {name}", "ko": "{name} 취득", "vi": "Đạt chứng chỉ {name}"},
    "certificate_schedule": {
        "en": "Check the exam schedule and syllabus",
        "ko": "시험 일정과 출제 범위 확인",
        "vi": "Xem lịch thi và nội dung thi",
    },
    "certificate_practice": {
        "en": "Practice with past and sample questions",
        "ko": "기출 및 예상 문제로 연습",
        "vi": "Luyện tập với đề thi cũ và đề mẫu",
    },
    "certificate_cv": {
        "en": "Add the credential to your CV once earned",
        "ko": "취득 후 CV에 자격증 추가",
        "vi": "Bổ sung chứng chỉ vào CV sau khi đạt được",
    },
    "skill_goal": {
        "en": "Build foundational hands-on skills in {name}",
        "ko": "{name} 기초 실무 역량 쌓기",
        "vi": "Xây dựng kỹ năng thực hành nền tảng về {name}",
    },
    "skill_docs": {
        "en": "Learn the core concepts and usage from the official {name} documentation",
        "ko": "{name} 공식 문서로 핵심 개념과 사용법 익히기",
        "vi": "Học các khái niệm cốt lõi và cách dùng {name} từ tài liệu chính thức",
    },
    "skill_project": {
        "en": "Build a small project using {name}",
        "ko": "{name}을(를) 활용한 작은 프로젝트 만들기",
        "vi": "Làm một dự án nhỏ sử dụng {name}",
    },
    "skill_cv": {
        "en": "Summarize the outcomes in your CV and portfolio",
        "ko": "결과를 CV와 포트폴리오에 정리하기",
        "vi": "Tóm tắt kết quả vào CV và portfolio",
    },
}


def _clean(text: str, limit: int) -> str:
    return " ".join(_URL.sub("", text).split())[:limit]


def _rules_text(gap: Gap, language: str = DEFAULT_LANGUAGE) -> tuple[str, tuple[str, ...]]:
    def text(key: str) -> str:
        return say(TEXTS[key], language, name=gap.name)

    if gap.kind == "certificate":
        return text("certificate_goal"), (text("certificate_schedule"), text("certificate_practice"), text("certificate_cv"))
    return text("skill_goal"), (text("skill_docs"), text("skill_project"), text("skill_cv"))


def roadmap_rules(gaps: list[Gap], resources: Resources, language: str = DEFAULT_LANGUAGE) -> list[Step]:
    steps = []
    for i, gap in enumerate(gaps[:MAX_STEPS], start=1):
        goal, activities = _rules_text(gap, language)
        steps.append(Step(i, gap.name, gap.kind, goal, activities, tuple(resources.for_gap(gap.name, gap.kind))))
    return steps


def _llm_input(job_title: str, job_text: str, criteria: list[str], gaps: list[Gap], have: list[str]) -> str:
    gap_lines = [f"{g.kind}: {escape_tags(g.name)}" for g in gaps[:MAX_STEPS]]
    safe_criteria = [escape_tags(c) for c in criteria]
    parts = ["<job>", escape_tags(job_title), escape_tags(job_text), "</job>", "<criteria>", *safe_criteria, "</criteria>"]
    parts += ["<gaps>", *gap_lines, "</gaps>", "<have>", ", ".join(escape_tags(h) for h in have), "</have>"]
    return "\n".join(parts)


def _finalize_roadmap(gaps: list[Gap], out: RoadmapLlmOut, resources: Resources, language: str = DEFAULT_LANGUAGE) -> list[Step]:
    by_name = {g.name.casefold(): g for g in gaps[:MAX_STEPS]}
    written: dict[str, tuple[str, tuple[str, ...]]] = {}
    for s in out.steps:
        gap = by_name.get(s.skill.strip().casefold())
        if gap is None or gap.name in written:
            continue  # a skill that is not a computed gap, or a repeat
        goal = _clean(s.goal, 200)
        activities = tuple(a for a in (_clean(x, 150) for x in s.activities) if a)
        if goal and activities:
            written[gap.name] = (goal, activities)
    if not written:
        raise LLMError("roadmap: no usable step")
    steps = []
    for i, gap in enumerate(gaps[:MAX_STEPS], start=1):
        # Gaps the model skipped keep the template, so every gap gets a step
        goal, activities = written.get(gap.name) or _rules_text(gap, language)
        steps.append(Step(i, gap.name, gap.kind, goal, activities, tuple(resources.for_gap(gap.name, gap.kind))))
    return steps


def roadmap_llm(
    gaps: list[Gap],
    job_title: str,
    job_text: str,
    criteria: list[str],
    have: list[str],
    resources: Resources,
    llm: LLMClient,
    language: str = DEFAULT_LANGUAGE,
) -> list[Step]:
    """LLM steps, validated. Raises LLMError when nothing usable comes back."""
    system = prompt("roadmap.md", language)
    out = llm.complete_json(system, _llm_input(job_title, job_text, criteria, gaps, have), RoadmapLlmOut, max_tokens=2000)
    if not written_in([" ".join([s.goal, *s.activities]) for s in out.steps], language):  # skill names stay as they are
        raise LLMError("wrong_language")
    return _finalize_roadmap(gaps, out, resources, language)


def make_roadmap(
    gaps: list[Gap],
    job_title: str,
    job_text: str,
    criteria: list[str],
    have: list[str],
    resources: Resources,
    llm: LLMClient | None,
    language: str = DEFAULT_LANGUAGE,
) -> tuple[list[Step], str]:
    """(steps, method); method is "llm:<model>" or "rules". LLM failures fall back to the template. Text in `language`."""
    if llm is not None and gaps:
        try:
            return roadmap_llm(gaps, job_title, job_text, criteria, have, resources, llm, language), f"llm:{llm.model}"
        except LLMError as e:
            log.warning("roadmap by LLM failed, using the template: %s", type(e).__name__)
            telemetry.fallback("roadmap", "llm_error")
    return roadmap_rules(gaps, resources, language), "rules"



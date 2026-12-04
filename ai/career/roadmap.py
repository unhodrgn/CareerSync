"""Skill roadmap for one job: one step per gap. LLM text when configured, a template otherwise.

The LLM writes only `goal` and `activities` for gaps computed in code; steps for any other skill are
dropped, URLs are stripped, and resources come only from data/learning_resources.yaml (D21).
"""
import asyncio
import logging
import re
from dataclasses import dataclass, field

from pydantic import BaseModel, Field

from ai.career.gaps import Gap
from ai.career.resources import Resource, Resources
from ai.guardrails.cv_clean import escape_tags
from ai.llm.client import LLMClient, LLMError
from ai.parsing.extract import PROMPT_DIR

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


def _clean(text: str, limit: int) -> str:
    return " ".join(_URL.sub("", text).split())[:limit]


def _rules_text(gap: Gap) -> tuple[str, tuple[str, ...]]:
    if gap.kind == "certificate":
        return f"Earn {gap.name}", ("Check the exam schedule and syllabus", "Practice with past and sample questions", "Add the credential to your CV once earned")
    return (
        f"Build foundational hands-on skills in {gap.name}",
        (
            f"Learn the core concepts and usage from the official {gap.name} documentation",
            f"Build a small project using {gap.name}",
            "Summarize the outcomes in your CV and portfolio",
        ),
    )


def roadmap_rules(gaps: list[Gap], resources: Resources) -> list[Step]:
    steps = []
    for i, gap in enumerate(gaps[:MAX_STEPS], start=1):
        goal, activities = _rules_text(gap)
        steps.append(Step(i, gap.name, gap.kind, goal, activities, tuple(resources.for_gap(gap.name, gap.kind))))
    return steps


def _llm_input(job_title: str, job_text: str, criteria: list[str], gaps: list[Gap], have: list[str]) -> str:
    gap_lines = [f"{g.kind}: {escape_tags(g.name)}" for g in gaps[:MAX_STEPS]]
    safe_criteria = [escape_tags(c) for c in criteria]
    parts = ["<job>", escape_tags(job_title), escape_tags(job_text), "</job>", "<criteria>", *safe_criteria, "</criteria>"]
    parts += ["<gaps>", *gap_lines, "</gaps>", "<have>", ", ".join(escape_tags(h) for h in have), "</have>"]
    return "\n".join(parts)


def _finalize_roadmap(gaps: list[Gap], out: RoadmapLlmOut, resources: Resources) -> list[Step]:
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
        goal, activities = written.get(gap.name) or _rules_text(gap)
        steps.append(Step(i, gap.name, gap.kind, goal, activities, tuple(resources.for_gap(gap.name, gap.kind))))
    return steps


def roadmap_llm(
    gaps: list[Gap], job_title: str, job_text: str, criteria: list[str], have: list[str], resources: Resources, llm: LLMClient
) -> list[Step]:
    """LLM steps, validated. Raises LLMError when nothing usable comes back."""
    prompt = (PROMPT_DIR / "roadmap.md").read_text(encoding="utf-8")
    out = llm.complete_json(prompt, _llm_input(job_title, job_text, criteria, gaps, have), RoadmapLlmOut, max_tokens=2000)
    return _finalize_roadmap(gaps, out, resources)


async def roadmap_llm_async(
    gaps: list[Gap], job_title: str, job_text: str, criteria: list[str], have: list[str], resources: Resources, llm: LLMClient
) -> list[Step]:
    """Async counterpart to `roadmap_llm`."""
    prompt = (PROMPT_DIR / "roadmap.md").read_text(encoding="utf-8")
    user = _llm_input(job_title, job_text, criteria, gaps, have)
    acomplete = getattr(llm, "acomplete_json", None)
    if acomplete is not None:
        out = await acomplete(prompt, user, RoadmapLlmOut, max_tokens=2000)
    else:
        out = await asyncio.to_thread(llm.complete_json, prompt, user, RoadmapLlmOut, 2000)
    return _finalize_roadmap(gaps, out, resources)


def make_roadmap(
    gaps: list[Gap],
    job_title: str,
    job_text: str,
    criteria: list[str],
    have: list[str],
    resources: Resources,
    llm: LLMClient | None,
) -> tuple[list[Step], str]:
    """(steps, method); method is "llm:<model>" or "rules". LLM failures fall back to the template."""
    if llm is not None and gaps:
        try:
            return roadmap_llm(gaps, job_title, job_text, criteria, have, resources, llm), f"llm:{llm.model}"
        except LLMError as e:
            log.warning("roadmap by LLM failed, using the template: %s", type(e).__name__)
    return roadmap_rules(gaps, resources), "rules"


async def make_roadmap_async(
    gaps: list[Gap],
    job_title: str,
    job_text: str,
    criteria: list[str],
    have: list[str],
    resources: Resources,
    llm: LLMClient | None,
) -> tuple[list[Step], str]:
    """Async counterpart to `make_roadmap`."""
    if llm is not None and gaps:
        try:
            return await roadmap_llm_async(gaps, job_title, job_text, criteria, have, resources, llm), f"llm:{llm.model}"
        except LLMError as e:
            log.warning("roadmap by LLM failed, using the template: %s", type(e).__name__)
    return roadmap_rules(gaps, resources), "rules"

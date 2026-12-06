"""Offline evaluation of scoring (3.4): labelled synthetic cases scored exactly as in production, and a report that
compares across prompt, model, embedding and skills versions.

Each case is a synthetic CV (masked here as at upload) with a job and criteria labelled `met` or not, and, for a met
criterion, a phrase its evidence should contain. A criterion counts as passed at `STRONG_SCORE` (75) or more, the
product's own bar for a strong criterion; rules give partial credit below it on purpose (a related skill, part of the
required years, D28's neutral 50). The report has:

- `agreement`: share of criteria where passed == met; `false_credit`: share of unmet criteria that passed (the worst
  error: points for something the CV does not show, AI rule 14); `missed`: share of met criteria that did not pass;
- `mean_met` / `mean_unmet`: mean score of met and of unmet criteria (how far apart scoring puts them, whatever the bar);
- `evidence_hit`: share of met-and-passed criteria whose evidence contains the expected phrase; `evidence_in_cv`:
  share of evidence quotes found in the masked text (must stay 1.0, AI rule 4);
- from the telemetry lines (`ai/llm/telemetry.py`): LLM calls, latency, tokens and estimated cost per feature, the
  scoring fallback rate and the share of LLM quotes dropped by the check.

No DB, no `app.*` (AI rule 8). The LLM, when given, is the production client; pytest runs this only without one.
"""
import hashlib
import json
import logging
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from ai.embedding.model import Embedder
from ai.embedding.skills import SkillDictionary
from ai.guardrails.evidence import quote_in_text
from ai.llm import telemetry
from ai.llm.client import LLMClient
from ai.parsing.extract import PROMPT_VERSION, structure_cv
from ai.parsing.pii import mask_pii
from ai.scoring.fit import STRONG_SCORE, score_candidate
from ai.scoring.types import Candidate, Criterion, JobContext

DEFAULT_CASES = Path(__file__).resolve().parents[2] / "data" / "eval" / "scoring_cases.json"


@dataclass(frozen=True)
class Label:
    criterion: Criterion
    met: bool
    evidence: str | None  # a phrase the evidence of a met criterion should contain


@dataclass(frozen=True)
class Case:
    id: str
    name: str  # the synthetic person's name, masked like the uploader's display name
    cv: str
    job: JobContext
    labels: tuple[Label, ...]


def load_cases(path: Path = DEFAULT_CASES) -> tuple[date, list[Case], str]:
    """(the date experience is counted to, the cases, a short hash of the file so reports name the set they used)."""
    raw = path.read_bytes()
    data = json.loads(raw)
    cases = []
    for c in data["cases"]:
        job = JobContext(title=c["job"]["title"], description=c["job"].get("description", ""))
        labels = tuple(
            Label(
                Criterion(i + 1, k["name"], k.get("description", ""), k["category"], k["weight"]),
                bool(k["met"]),
                k.get("evidence"),
            )
            for i, k in enumerate(c["criteria"])
        )
        cases.append(Case(c["id"], c["name"], c["cv"], job, labels))
    return date.fromisoformat(data["today"]), cases, hashlib.sha256(raw).hexdigest()[:12]


class _Lines(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.INFO)
        self.events: list[dict[str, str]] = []

    def emit(self, record: logging.LogRecord) -> None:
        event, *pairs = record.getMessage().split(" ")
        self.events.append({"event": event, **dict(p.split("=", 1) for p in pairs if "=" in p)})


def _rate(part: int, whole: int) -> float | None:
    return round(part / whole, 4) if whole else None


def _percentile(values: list[int], q: float) -> int | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, round(q * (len(ordered) - 1)))]


def _int(v: str | None) -> int | None:
    return int(v) if v and v.isdigit() else None


def run_eval(
    cases: list[Case],
    *,
    today: date,
    skills: SkillDictionary,
    embedder: Embedder,
    llm: LLMClient | None,
    cases_hash: str = "",
) -> dict:
    lines = _Lines()
    telemetry.log.addHandler(lines)
    items = []
    try:
        for case in cases:
            masked = mask_pii(case.cv, [case.name]).text
            profile, _ = structure_cv(masked, skills, llm)
            results = score_candidate(
                [lb.criterion for lb in case.labels],
                Candidate(profile, masked),
                case.job,
                skills=skills,
                embedder=embedder,
                llm=llm,
                today=today,
            )
            for lb, r in zip(case.labels, results, strict=True):
                passed = r.score >= STRONG_SCORE
                items.append(
                    {
                        "case": case.id,
                        "criterion": lb.criterion.name,
                        "category": lb.criterion.category,
                        "met": lb.met,
                        "score": r.score,
                        "passed": passed,
                        "method": r.method,
                        "evidence_hit": (
                            any(lb.evidence.lower() in q.lower() for q in r.evidence)
                            if lb.met and passed and lb.evidence
                            else None
                        ),
                        "evidence_in_cv": [quote_in_text(q, masked) for q in r.evidence],
                    }
                )
    finally:
        telemetry.log.removeHandler(lines)

    def summary(rows: list[dict]) -> dict:
        met = [x for x in rows if x["met"]]
        unmet = [x for x in rows if not x["met"]]
        hits = [x["evidence_hit"] for x in rows if x["evidence_hit"] is not None]
        quotes = [ok for x in rows for ok in x["evidence_in_cv"]]
        return {
            "criteria": len(rows),
            "agreement": _rate(sum(x["passed"] == x["met"] for x in rows), len(rows)),
            "false_credit": _rate(sum(x["passed"] for x in unmet), len(unmet)),
            "missed": _rate(sum(not x["passed"] for x in met), len(met)),
            "mean_met": round(sum(x["score"] for x in met) / len(met), 1) if met else None,
            "mean_unmet": round(sum(x["score"] for x in unmet) / len(unmet), 1) if unmet else None,
            "evidence_hit": _rate(sum(hits), len(hits)),
            "evidence_in_cv": _rate(sum(quotes), len(quotes)),
        }

    by_category: dict[str, list[dict]] = defaultdict(list)
    for x in items:
        by_category[x["category"]].append(x)

    calls = [e for e in lines.events if e["event"] == "ai_call"]
    per_feature: dict[str, dict] = {}
    for feature in sorted({e["feature"] for e in calls}):
        mine = [e for e in calls if e["feature"] == feature]
        latency = [v for e in mine if (v := _int(e.get("latency_ms"))) is not None]
        costs = [float(e["cost_usd"]) for e in mine if e.get("cost_usd") not in (None, "-")]
        per_feature[feature] = {
            "calls": len(mine),
            "errors": sum(e.get("outcome") != "ok" for e in mine),
            "latency_ms_p50": _percentile(latency, 0.5),
            "latency_ms_p95": _percentile(latency, 0.95),
            "in_tokens": sum(_int(e.get("in_tokens")) or 0 for e in mine),
            "out_tokens": sum(_int(e.get("out_tokens")) or 0 for e in mine),
            "cost_usd": round(sum(costs), 6) if len(costs) == len(mine) else None,
        }
    fallbacks = Counter(e["reason"] for e in lines.events if e["event"] == "ai_fallback" and e.get("feature") == "scoring")
    llm_scored = sum(x["method"].startswith("llm:") for x in items)
    quote_lines = [e for e in lines.events if e["event"] == "ai_quotes" and e.get("feature") == "scoring"]
    returned = sum(_int(e.get("returned")) or 0 for e in quote_lines)
    kept = sum(_int(e.get("kept")) or 0 for e in quote_lines)

    return {
        "versions": {
            "mode": "llm" if llm is not None else "rules",
            "model": getattr(llm, "model", None),
            "embedding": embedder.name,
            "prompt": PROMPT_VERSION,
            "skills": skills.version,
            "cases": cases_hash,
        },
        "metrics": {
            **summary(items),
            "scoring_fallback_rate": _rate(sum(fallbacks.values()), sum(fallbacks.values()) + llm_scored),
            "scoring_fallbacks": dict(fallbacks),
            "scoring_quotes_dropped": _rate(returned - kept, returned),
        },
        "by_category": {cat: summary(rows) for cat, rows in sorted(by_category.items())},
        "llm": per_feature,
        "items": items,
    }


def compare(report: dict, baseline: dict) -> list[str]:
    """One line per top-level metric and category agreement: baseline → now (difference)."""
    out = [f"versions: {baseline['versions']} → {report['versions']}"]

    def line(label: str, old: object, new: object) -> None:
        if isinstance(old, int | float) and isinstance(new, int | float) and not isinstance(old, bool):
            out.append(f"{label}: {old} → {new} ({new - old:+.4f})")
        elif old != new:
            out.append(f"{label}: {old} → {new}")

    for key, new in report["metrics"].items():
        line(key, baseline["metrics"].get(key), new)
    for cat, new in report["by_category"].items():
        line(f"{cat}.agreement", baseline["by_category"].get(cat, {}).get("agreement"), new["agreement"])
    return out

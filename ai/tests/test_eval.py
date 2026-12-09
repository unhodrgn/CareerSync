"""The offline scoring evaluation (3.4) in rules mode: the runner, the report and a regression guard on rules scoring.

The thresholds are the rules results on data/eval/scoring_cases.json when this was written; a change to a scorer or a
label that moves them must be looked at, not just re-pinned. The real-model run (`--mode llm`) is never part of pytest.
"""
import importlib.util
from pathlib import Path

import pytest

from ai.eval.run import compare, load_cases, run_eval
from ai.llm.client import LLMError
from ai.tests.helpers import EMBEDDER, SKILLS, FakeLLM

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def cases():
    return load_cases()


@pytest.fixture(scope="module")
def report(cases):
    today, items, cases_hash = cases
    return run_eval(items, today=today, skills=SKILLS, embedder=EMBEDDER, llm=None, cases_hash=cases_hash)


def test_the_case_file_is_labelled_and_weighted(cases):
    _today, items, _hash = cases
    assert len(items) >= 12
    for case in items:
        assert sum(lb.criterion.weight for lb in case.labels) == 100, case.id
        assert any(lb.met for lb in case.labels) and any(not lb.met for lb in case.labels), case.id


def test_the_report_names_what_it_measured(report, cases):
    assert report["versions"] == {
        "mode": "rules",
        "model": None,
        "embedding": EMBEDDER.name,
        "prompt": "v3",
        "skills": SKILLS.version,
        "cases": cases[2],
    }
    assert report["metrics"]["criteria"] == len(report["items"]) == sum(len(c.labels) for c in cases[1])
    assert report["llm"] == {} and report["metrics"]["scoring_fallback_rate"] is None


def test_rules_scoring_does_not_regress(report):
    m, by = report["metrics"], report["by_category"]
    assert m["evidence_in_cv"] == 1.0  # every quote is a line of the masked CV (AI rule 4, rule 14)
    assert m["false_credit"] <= 0.05
    assert m["agreement"] >= 0.8
    assert m["mean_met"] - m["mean_unmet"] >= 50
    for category in ("skill", "certificate"):
        assert (by[category]["agreement"], by[category]["false_credit"]) == (1.0, 0.0), category


def test_an_llm_run_counts_scoring_fallbacks(cases):
    today, items, _hash = cases
    out = run_eval(items[:2], today=today, skills=SKILLS, embedder=EMBEDDER, llm=FakeLLM(*[LLMError("down")] * 50))
    m = out["metrics"]
    assert out["versions"]["mode"] == "llm" and out["versions"]["model"] == "fake-llm"
    llm_criteria = sum(x["category"] in ("project", "other") for x in out["items"])
    assert m["scoring_fallbacks"] == {"llm_error": llm_criteria} and m["scoring_fallback_rate"] == 1.0


def test_compare_prints_each_change(report):
    worse = {**report, "metrics": {**report["metrics"], "agreement": report["metrics"]["agreement"] - 0.1}}
    lines = compare(worse, report)
    assert any(line.startswith("agreement: ") and "(-0.1000)" in line for line in lines)


def _script():
    spec = importlib.util.spec_from_file_location("run_eval", ROOT / "scripts" / "run_eval.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_script_refuses_the_real_model_unless_ai_mode_is_llm(monkeypatch, capsys):
    monkeypatch.setenv("CAREERSYNC_DOTENV", "0")
    monkeypatch.setenv("AI_MODE", "rules")
    assert _script().main(["--mode", "llm"]) == 2
    assert "AI_MODE=llm" in capsys.readouterr().err


def test_the_script_writes_a_rules_report(monkeypatch, tmp_path, capsys):
    monkeypatch.setenv("CAREERSYNC_DOTENV", "0")
    monkeypatch.setenv("EMBEDDING_MODEL", "hashing-ngram-v1")
    out = tmp_path / "report.json"
    assert _script().main(["--out", str(out)]) == 0
    assert '"mode": "rules"' in out.read_text(encoding="utf-8")
    assert "skill:" in capsys.readouterr().out


def test_min_interval_spaces_llm_calls_and_keeps_the_model_name():
    import time

    from pydantic import BaseModel

    class Out(BaseModel):
        ok: bool

    paced = _script()._Paced(FakeLLM({"ok": True}, {"ok": True}), 0.2)
    start = time.monotonic()
    assert paced.complete_json("s", "u", Out).ok and paced.complete_json("s", "u", Out).ok
    assert time.monotonic() - start >= 0.15  # below 0.2: Windows clock ticks are ~15 ms
    assert paced.model == "fake-llm"

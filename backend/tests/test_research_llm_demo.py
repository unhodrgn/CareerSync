"""Offline contract tests for the opt-in research module. All fixtures are fictional."""
import hashlib
import json
from copy import deepcopy

import pytest

from app.services import research_llm_demo as r


def fixture_bundle():
    payload = {
        "title": "Fictional API developer",
        "jd": "Develop APIs using Python.",
        "criteria": [{"id": "C1", "name": "Python API", "description": "Use Python for APIs",
                      "category": "skill", "weight": 100, "required": True, "evidence_only": False}],
        "cv": "Fictional CV. Built APIs using Python.",
        "closed_world": False, "reference_date": "2026-11-29",
    }
    structure = {"rows": [{"criterion_id": "C1", "requirement": "Develop APIs",
                          "jd_quotes": ["Develop APIs using Python."],
                          "cv_evidence": [{"quote": "Built APIs using Python.", "interpretation": "Self-reported work", "polarity": "supports"}],
                          "uncertainty": "Verify scope"}]}
    fit = {"rows": [{"criterion_id": "C1", "condition": "met", "evidence_level": "direct",
                     "score": 75, "related_months": None, "reason": "Reported API work",
                     "evidence": ["Built APIs using Python."], "verify": ["Personal contribution"]}]}
    questions = {"questions": [{"criterion_id": "C1", "depth": i//2+1,
                                "question": "Explain API work " + str(i), "intent": "Verify scope",
                                "cv_quote": "Built APIs using Python.", "target": "Personal contribution"} for i in range(6)]}
    def calls(cid):
        return [{"key": cid + suffix, "status": "ok", "model": "fake", "effort": "low",
                 "input": inp, "output": out, "elapsed_seconds": 1, "fingerprint": cid+suffix,
                 "max_tokens": n} for suffix, inp, out, n in [
                    ("_r1_B_structure", payload, structure, 6000),
                    ("_r1_B", {**payload, "structured_analysis": structure["rows"]}, fit, 6000),
                    ("_interview_C", r.interview_input(payload, fit["rows"]), questions, 4000)]]
    return {"model": "fake", "effort": "low", "prompts": {"structure": "s", "fit": "f", "interview": "q"},
            "source_run": "test", "reference_date": "2026-11-29",
            "source_archive_sha256": "test", "protocol_sha256": "test", "permission": "provisional",
            "candidates": [{"id": cid, "calls": calls(cid)} for cid in r.IDS]}


class ReplayClient:
    model = "fake"
    effort = "low"
    def __init__(self, candidate):
        self.calls = iter(candidate["calls"])
        self.count = 0

    def complete_json(self, prompt, user, schema, max_tokens):
        record = next(self.calls)
        assert json.loads(user) == record["input"]
        assert max_tokens == record["max_tokens"]
        assert prompt == ("s", "f", "q")[self.count]
        self.count += 1
        return schema.model_validate(record["output"])


def test_pinned_bundle(tmp_path, monkeypatch):
    p = tmp_path / "fixture.json"
    p.write_text(json.dumps(fixture_bundle()), encoding="utf-8")
    monkeypatch.setenv("CAREERSYNC_RESEARCH_BUNDLE", str(p))
    monkeypatch.setattr(r, "BUNDLE_SHA", hashlib.sha256(p.read_bytes()).hexdigest())
    assert len(r.load_bundle()["candidates"]) == 5
    p.write_text("{}", encoding="utf-8")
    with pytest.raises(ValueError, match="hash"):
        r.load_bundle()


def test_replay_unchanged_fit_and_question_link():
    b = fixture_bundle()
    s = r.state(b, (1, 1))
    assert len(s["recorded"]) == 5
    result = s["recorded"][0]
    assert result["fit"] == 75 and result["qualification"] == "met"
    assert result["assessment"][0]["contribution"] == 75
    assert result["questions"][0]["assessment_verify"] == ["Personal contribution"]
    assert result["mode"] == "recorded"
    assert all(q["quote_exact"] for q in result["questions"])


def test_tampered_link_rejected():
    b = fixture_bundle()
    c = deepcopy(b["candidates"][0])
    c["calls"][2]["input"]["assessment"] = []
    with pytest.raises(ValueError, match="assessment link"):
        r.replay(b, c)


def test_no_silent_fallback_and_schema_validation():
    b = fixture_bundle()
    with pytest.raises(ValueError):
        r.run_live(b, b["candidates"][0], None)
    with pytest.raises(ValueError):
        r.LiveRequest(confirmed=False)
    with pytest.raises(ValueError):
        r.LiveRequest(confirmed=True, cv="not allowed")


def test_exact_three_calls_and_cache(monkeypatch):
    b = fixture_bundle()
    monkeypatch.setenv("CAREERSYNC_RESEARCH_LIVE", "1")
    monkeypatch.setenv("CAREERSYNC_RESEARCH_JD_PERMISSION", "confirmed")
    monkeypatch.setattr(r, "_live", {})
    monkeypatch.setattr(r, "_attempted", set())
    c = ReplayClient(b["candidates"][0])
    result = r.evaluate_once(b, (1, 1), "IT01-A", c)
    assert c.count == 3 and result["mode"] == "live"
    assert r.evaluate_once(b, (1, 1), "IT01-A", c) == result
    assert c.count == 3
    assert len(r.state(b, (1, 1))["live"]) == 1
    assert not r.state(b, (2, 1))["live"]
    with pytest.raises(ValueError):
        r.evaluate_once(b, (2, 1), "IT01-A", c)


def test_disabled_live(monkeypatch):
    monkeypatch.delenv("CAREERSYNC_RESEARCH_LIVE", raising=False)
    monkeypatch.delenv("CAREERSYNC_RESEARCH_JD_PERMISSION", raising=False)
    b = fixture_bundle()
    with pytest.raises(ValueError):
        r.evaluate_once(b, (1, 1), "IT01-A", ReplayClient(b["candidates"][0]))


def test_route_disabled_and_auth(client, world, monkeypatch):
    monkeypatch.delenv("CAREERSYNC_RESEARCH_UI", raising=False)
    path = f"/api/jobs/{world['job'].id}/research-llm"
    assert client.get(path).status_code == 401
    assert client.get(path, headers=world["seeker"]).status_code == 403
    response = client.get(path, headers=world["recruiter"])
    assert response.status_code == 404 and response.json()["code"] == "RESEARCH_DISABLED"


def test_route_owner_readonly(client, world, monkeypatch):
    # Starlette's default TestClient peer is not loopback; create an explicit local peer.
    from fastapi.testclient import TestClient
    from app.main import app
    from app.models import Evaluation
    from app.db.session import get_db
    from sqlalchemy import select, func

    db = app.dependency_overrides[get_db]()
    local = TestClient(app, client=("127.0.0.1", 50000))
    monkeypatch.setenv("CAREERSYNC_RESEARCH_UI", "1")
    monkeypatch.delenv("CAREERSYNC_RESEARCH_LIVE", raising=False)
    monkeypatch.setattr(r, "load_bundle", fixture_bundle)
    path = f"/api/jobs/{world['job'].id}/research-llm"
    before = db.scalar(select(func.count()).select_from(Evaluation))
    assert local.get(path, headers=world["rival"]).status_code == 404
    res = local.get(path, headers=world["recruiter"])
    assert res.status_code == 200 and res.headers["cache-control"] == "no-store"
    assert len(res.json()["recorded"]) == 5
    assert local.post(path+"/IT01-A", headers=world["recruiter"], json={"confirmed": True}).status_code == 403
    assert db.scalar(select(func.count()).select_from(Evaluation)) == before

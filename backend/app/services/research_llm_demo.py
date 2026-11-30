"""Opt-in local research case: measured IT01 replay and bounded live LLM evaluation.

Never uses an application's CV, changes a job, stores an evaluation or makes a hiring
decision. The private, hash-pinned bundle is supplied locally, not committed to Git.
"""
import hashlib
import json
import os
import threading
import time
from collections import Counter
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

BUNDLE_SHA = "51a7f2f5e453e4cf35ffd9b0c2d19793743e0920d0eecf3a0a1e2e625958a214"
IDS = tuple("IT01-" + x for x in "ABCDE")
_lock = threading.Lock()
_live = {}
_attempted = set()


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Evidence(Strict):
    quote: str = Field(min_length=1, max_length=700)
    interpretation: str = Field(min_length=1, max_length=400)
    polarity: Literal["supports", "contradicts", "ambiguous"]


class StructuredRow(Strict):
    criterion_id: str
    requirement: str = Field(max_length=600)
    jd_quotes: list[str] = Field(max_length=4)
    cv_evidence: list[Evidence] = Field(max_length=6)
    uncertainty: str = Field(max_length=400)


class Structured(Strict):
    rows: list[StructuredRow]


class FitRow(Strict):
    criterion_id: str
    condition: Literal["met", "not_met", "unknown"]
    evidence_level: Literal["direct", "claim", "negative", "none"]
    score: Literal[0, 25, 50, 75, 100]
    related_months: int | None = Field(ge=0, le=600)
    reason: str = Field(min_length=1, max_length=600)
    evidence: list[str] = Field(max_length=6)
    verify: list[str] = Field(max_length=3)


class FitOut(Strict):
    rows: list[FitRow]


class Question(Strict):
    criterion_id: str
    depth: Literal[1, 2, 3]
    question: str = Field(min_length=5, max_length=500)
    intent: str = Field(min_length=1, max_length=400)
    cv_quote: str | None
    target: str = Field(min_length=1, max_length=400)


class Questions(Strict):
    questions: list[Question] = Field(min_length=6, max_length=6)


class LiveRequest(Strict):
    confirmed: Literal[True]


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":")).encode()).hexdigest()


def load_bundle():
    # Deliberately no HTTP-upload or arbitrary-path request parameter.
    path = Path(os.environ["CAREERSYNC_RESEARCH_BUNDLE"])
    with path.open("rb") as f:
        raw = f.read(512_001)
    if len(raw) > 512_000 or hashlib.sha256(raw).hexdigest() != BUNDLE_SHA:
        raise ValueError("Private research bundle hash mismatch")
    bundle = json.loads(raw)
    if [c["id"] for c in bundle["candidates"]] != list(IDS):
        raise ValueError("Unexpected research IDs")
    return bundle


def exact(quote, source):
    return isinstance(quote, str) and bool(quote.strip()) and quote in source


def criterion_map(payload):
    cs = {c["id"]: c for c in payload["criteria"]}
    if len(cs) != len(payload["criteria"]) or sum(c["weight"] for c in cs.values()) != 100:
        raise ValueError("Invalid criteria or weights")
    return cs


def check_ids(rows, cs):
    ids = [r["criterion_id"] for r in rows]
    if len(ids) != len(cs) or set(ids) != set(cs):
        raise ValueError("Missing or duplicated criterion")


def clean_structure(payload, output):
    rows = Structured.model_validate(output).model_dump(mode="json")["rows"]
    check_ids(rows, criterion_map(payload))
    warnings = []
    for row in rows:
        jd = [q for q in row["jd_quotes"] if exact(q, payload["jd"])]
        cv = [e for e in row["cv_evidence"] if exact(e["quote"], payload["cv"])]
        if len(jd) != len(row["jd_quotes"]) or len(cv) != len(row["cv_evidence"]):
            warnings.append(row["criterion_id"] + ": 중간 인용 불일치 제거")
        row["jd_quotes"], row["cv_evidence"] = jd, cv
    return rows, warnings


def interview_input(payload, assessment):
    # Keep the v14 C input contract: final criterion rows, not a freeform summary.
    return {**{k: payload[k] for k in ("title", "jd", "criteria", "reference_date", "cv")},
            "assessment": assessment}


def present(cid, payload, mid, fit, questions, *, mode, model, effort, elapsed, fingerprints):
    cs = criterion_map(payload)
    structure, warnings = clean_structure(payload, mid)
    rows = FitOut.model_validate(fit).model_dump(mode="json")["rows"]
    check_ids(rows, cs)
    output, required = [], []
    for row in rows:
        c = cs[row["criterion_id"]]
        quotes = [{"text": q, "exact": exact(q, payload["cv"])} for q in row["evidence"]]
        flags = []
        if any(not q["exact"] for q in quotes):
            flags.append("원문에 없는 인용")
        if row["condition"] == "met" and not any(q["exact"] for q in quotes):
            flags.append("충족 판단의 원문 근거 부족")
        if c["evidence_only"] and row["condition"] != "unknown":
            flags.append("정성적 주장: 확인 필요")
        if not payload["closed_world"] and row["condition"] == "not_met" and row["evidence_level"] == "none":
            flags.append("미기재와 미충족의 구분 검토 필요")
        if c["required"]:
            required.append(row["condition"])
        output.append({**row, "name": c["name"], "weight": c["weight"],
                       "required": c["required"], "contribution": c["weight"] * row["score"] / 100,
                       "quotes": quotes, "flags": flags})
    gate = ("no_required" if not required else "not_met" if "not_met" in required
            else "unknown" if "unknown" in required else "met")
    qs = Questions.model_validate(questions).model_dump(mode="json")["questions"]
    if Counter(q["depth"] for q in qs) != {1: 2, 2: 2, 3: 2}:
        warnings.append("난이도 2/2/2 배분 미충족")
    if len({q["question"] for q in qs}) != len(qs):
        warnings.append("중복 질문 검토 필요")
    for q in qs:
        if q["criterion_id"] not in cs:
            raise ValueError("Invalid question criterion")
        q["criterion_name"] = cs[q["criterion_id"]]["name"]
        q["quote_exact"] = None if q["cv_quote"] is None else exact(q["cv_quote"], payload["cv"])
        q["assessment_verify"] = next(r["verify"] for r in rows if r["criterion_id"] == q["criterion_id"])
    return {"id": cid, "mode": mode, "method": "research_llm_v14_B_C", "model": model,
            "effort": effort, "elapsed_seconds": elapsed, "input_sha256": digest(payload),
            "assessment_sha256": digest(rows), "fingerprints": fingerprints,
            "cv": payload["cv"], "structure": structure, "assessment": output,
            "fit": sum(r["contribution"] for r in output), "qualification": gate,
            "warnings": warnings, "questions": qs}


def replay(bundle, candidate):
    a, b, c = candidate["calls"]
    payload = a["input"]
    cid = candidate["id"]
    if [x["key"] for x in (a,b,c)] != [cid+"_r1_B_structure",cid+"_r1_B",cid+"_interview_C"]:
        raise ValueError("Wrong call linkage")
    if any(x["status"] != "ok" or x["model"] != bundle["model"] or x["effort"] != bundle["effort"]
           for x in (a,b,c)):
        raise ValueError("Unsuccessful or incompatible recorded call")
    structure, _ = clean_structure(payload, a["output"])
    if b["input"] != {**payload, "structured_analysis": structure}:
        raise ValueError("Recorded structure link mismatch")
    if c["input"] != interview_input(payload, b["output"]["rows"]):
        raise ValueError("Recorded assessment link mismatch")
    return present(cid, payload, a["output"], b["output"], c["output"], mode="recorded",
                   model=bundle["model"], effort=bundle["effort"],
                   elapsed=sum(x["elapsed_seconds"] for x in (a,b,c)),
                   fingerprints=[x["fingerprint"] for x in (a,b,c)])


def run_live(bundle, candidate, client):
    if client is None or client.model != bundle["model"] or getattr(client, "effort", None) != bundle["effort"]:
        raise ValueError("Use the recorded LLM model and effort; no fallback")
    payload = candidate["calls"][0]["input"]
    prompts = bundle["prompts"]
    started = time.perf_counter()
    def call(name, data, schema, limit):
        response = client.complete_json(prompts[name], json.dumps(data, ensure_ascii=False), schema, max_tokens=limit)
        return schema.model_validate(response.model_dump(mode="json")).model_dump(mode="json")
    mid = call("structure", payload, Structured, 6000)
    cleaned, _ = clean_structure(payload, mid)
    fit = call("fit", {**payload, "structured_analysis": cleaned}, FitOut, 6000)
    check_ids(fit["rows"], criterion_map(payload))
    # Preserve the exact v14 C input; flag questionable quotes for human review.
    questions = call("interview", interview_input(payload, fit["rows"]), Questions, 4000)
    return present(candidate["id"], payload, mid, fit, questions, mode="live",
                   model=bundle["model"], effort=bundle["effort"],
                   elapsed=time.perf_counter()-started, fingerprints=[])


def live_allowed():
    # A second explicit operator opt-in: only after checking permission to send the real JD.
    return os.getenv("CAREERSYNC_RESEARCH_LIVE") == "1" and os.getenv("CAREERSYNC_RESEARCH_JD_PERMISSION") == "confirmed"


def state(bundle, owner):
    payload = bundle["candidates"][0]["calls"][0]["input"]
    with _lock:
        live = [_live[(owner, cid)] for cid in IDS if (owner, cid) in _live]
        attempted = [cid for cid in IDS if cid in _attempted]
    return {"title": payload["title"], "jd": payload["jd"], "criteria": payload["criteria"],
            "reference_date": bundle["reference_date"], "source_run": bundle["source_run"],
            "source_archive_sha256": bundle["source_archive_sha256"], "protocol_sha256": bundle["protocol_sha256"],
            "permission": bundle["permission"], "recorded": [replay(bundle, c) for c in bundle["candidates"]],
            "live": live, "attempted": attempted, "live_allowed": live_allowed()}


def evaluate_once(bundle, owner, cid, client):
    if cid not in IDS or not live_allowed():
        raise ValueError("Live mode disabled or invalid ID")
    key = (owner, cid)
    with _lock:
        if key in _live:
            return _live[key]
        # Globally at most one attempt per candidate in this server process.
        if cid in _attempted:
            raise ValueError("Already attempted; inspect before restarting server")
        _attempted.add(cid)
        candidate = next(c for c in bundle["candidates"] if c["id"] == cid)
        result = run_live(bundle, candidate, client)
        _live[key] = result
        return result

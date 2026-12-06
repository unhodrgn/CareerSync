"""PII-free AI telemetry (3.4): one line per LLM call, rules fallback and quote check; numbers and fixed names only."""
import logging
from types import SimpleNamespace

import httpx
import pytest
from pydantic import BaseModel

from ai.llm import telemetry
from ai.llm.client import AnthropicClient, GroqClient, LLMError
from ai.scoring.scorers import RubricOut
from ai.scoring.types import Criterion
from ai.tests.helpers import FakeLLM
from ai.tests.test_scoring import _score

# What a CV line looks like after masking misses something: it must never reach a telemetry line
CV_TEXT = "홍길동 hong.gildong@example.com 010-9876-5432 Kafka 운영"


class _Out(BaseModel):
    answer: str


@pytest.fixture
def lines(caplog):
    """The telemetry lines logged during the test (the logger has its own handler and does not propagate)."""
    caplog.set_level(logging.INFO, logger=telemetry.log.name)
    telemetry.log.addHandler(caplog.handler)
    yield lambda: [r.getMessage() for r in caplog.records if r.name == telemetry.log.name]
    telemetry.log.removeHandler(caplog.handler)


@pytest.fixture
def prices(monkeypatch):
    monkeypatch.setenv("LLM_INPUT_USD_PER_MTOK", "0.15")
    monkeypatch.setenv("LLM_OUTPUT_USD_PER_MTOK", "0.60")


def _fields(line: str) -> dict[str, str]:
    kind, *pairs = line.split(" ")
    return {"event": kind, **dict(p.split("=", 1) for p in pairs)}


def _groq(handler, max_retries: int = 0) -> GroqClient:
    client = GroqClient(api_key="gsk-test", max_retries=max_retries)
    client._retry_backoff = 0
    client._client = httpx.Client(transport=httpx.MockTransport(handler))
    return client


def _no_cv_text(line: str):
    for part in ("홍길동", "hong.gildong", "example.com", "010-9876", "Kafka", "system rules"):
        assert part not in line


def test_a_groq_call_logs_tokens_cost_and_latency_but_no_prompt_text(lines, prices):
    def handler(_request):
        return httpx.Response(
            200,
            json={
                "choices": [{"finish_reason": "stop", "message": {"content": '{"answer": "ok"}'}}],
                "usage": {"prompt_tokens": 1000, "completion_tokens": 200},
            },
        )

    assert _groq(handler).complete_json("system rules", CV_TEXT, _Out) == _Out(answer="ok")
    [line] = lines()
    f = _fields(line)
    assert f["event"] == "ai_call" and f["feature"] == "_Out" and f["provider"] == "groq"
    assert f["model"] == "openai/gpt-oss-120b" and f["outcome"] == "ok"
    assert (f["in_tokens"], f["out_tokens"]) == ("1000", "200")
    assert f["cost_usd"] == "0.000270"  # 1000 × 0.15/1M + 200 × 0.60/1M
    assert int(f["latency_ms"]) >= 0
    _no_cv_text(line)


def test_an_invalid_answer_that_echoes_the_cv_logs_only_its_kind(lines):
    def handler(_request):
        return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": CV_TEXT}}]})

    with pytest.raises(LLMError):
        _groq(handler).complete_json("system rules", CV_TEXT, _Out)
    [line] = lines()
    f = _fields(line)
    assert f["outcome"] == "invalid_output" and f["in_tokens"] == "-" and f["cost_usd"] == "-"
    _no_cv_text(line)


@pytest.mark.parametrize(
    ("respond", "outcome"),
    [
        (lambda _r: httpx.Response(429, json={}), "http_429"),
        (lambda _r: httpx.Response(400, json={}), "http_400"),
        (lambda r: (_ for _ in ()).throw(httpx.ReadTimeout("slow", request=r)), "timeout"),
        (lambda r: (_ for _ in ()).throw(httpx.ConnectError("down", request=r)), "connection"),
    ],
)
def test_groq_failures_log_a_fixed_outcome(lines, respond, outcome):
    with pytest.raises(LLMError):
        _groq(respond).complete_json("s", "u", _Out)
    assert _fields(lines()[0])["outcome"] == outcome


def test_an_open_circuit_is_logged(lines):
    client = _groq(lambda _r: httpx.Response(200, json={}))
    client._breaker._opened_until = float("inf")
    with pytest.raises(LLMError):
        client.complete_json("s", "u", _Out)
    assert _fields(lines()[0])["outcome"] == "circuit_open"


def _anthropic(outcome) -> AnthropicClient:
    def parse(**_kwargs):
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome

    client = AnthropicClient(api_key="sk-test")
    client._client = SimpleNamespace(messages=SimpleNamespace(parse=parse))
    return client


def test_an_anthropic_call_logs_its_usage(lines, prices):
    response = SimpleNamespace(
        stop_reason="end_turn", parsed_output=_Out(answer="ok"), usage=SimpleNamespace(input_tokens=2000, output_tokens=100)
    )
    _anthropic(response).complete_json("s", CV_TEXT, _Out)
    f = _fields(lines()[0])
    assert (f["provider"], f["in_tokens"], f["out_tokens"], f["outcome"]) == ("anthropic", "2000", "100", "ok")
    assert f["cost_usd"] == "0.000360"


def test_an_anthropic_refusal_is_invalid_output(lines):
    with pytest.raises(LLMError):
        _anthropic(SimpleNamespace(stop_reason="refusal", parsed_output=None)).complete_json("s", "u", _Out)
    assert _fields(lines()[0])["outcome"] == "invalid_output"


@pytest.mark.parametrize(("value", "expected"), [(None, None), ("", None), ("abc", None), ("-1", None), ("0.5", 0.5)])
def test_prices_come_only_from_valid_config(monkeypatch, value, expected):
    if value is None:
        monkeypatch.delenv("LLM_INPUT_USD_PER_MTOK", raising=False)
    else:
        monkeypatch.setenv("LLM_INPUT_USD_PER_MTOK", value)
    assert telemetry.prices()[0] == expected


def test_known_schemas_name_their_feature():
    assert telemetry.feature_of(RubricOut) == "scoring"
    assert telemetry.feature_of(_Out) == "_Out"


def test_scoring_logs_its_fallback_and_the_quotes_it_dropped(lines):
    other = Criterion(1, "협업 능력", "팀 단위로 동료와 협업한 경험", "other", 100)
    invented = {"level": 100, "reason": "x", "evidence": ["쿠버네티스 클러스터 100대 운영"]}
    assert _score(other, llm=FakeLLM(invented, invented)).method == "retrieval"
    assert lines() == [
        "ai_quotes feature=scoring returned=1 kept=0",
        "ai_quotes feature=scoring returned=1 kept=0",
        "ai_fallback feature=scoring reason=no_verified_quote",
    ]


def test_scoring_logs_an_llm_failure_as_a_fallback(lines):
    other = Criterion(1, "협업 능력", "팀 단위로 동료와 협업한 경험", "other", 100)
    _score(other, llm=FakeLLM(LLMError("down")))
    assert lines() == ["ai_fallback feature=scoring reason=llm_error"]


def test_cv_structuring_logs_its_fallback(lines):
    from ai.parsing.extract import structure_cv
    from ai.tests.helpers import SAMPLE_CV, SKILLS

    assert structure_cv(SAMPLE_CV, SKILLS, FakeLLM(LLMError("down")))[1] == "rules"
    assert lines() == ["ai_fallback feature=cv_structure reason=llm_error"]


def test_cv_review_logs_its_quotes_and_fallback_without_cv_text(lines):
    from ai.career.cv_review import make_llm_review
    from ai.tests.helpers import SAMPLE_CV

    invented = {"strengths": [{"title": "Kafka", "detail": "운영 경험", "cv_quote": "Kafka 클러스터 50대 운영"}], "improvements": []}
    assert make_llm_review(SAMPLE_CV, [], FakeLLM(invented)) == (None, "rules")
    assert lines() == ["ai_quotes feature=cv_review returned=1 kept=0", "ai_fallback feature=cv_review reason=llm_error"]


def test_a_call_that_retried_a_bad_output_counts_the_tokens_of_both_responses():
    call = telemetry.Call()
    call.usage(1000, 500)
    call.usage(None, None)  # a response without usage keeps what was counted
    call.usage(1000, 600)
    assert (call.in_tokens, call.out_tokens) == (2000, 1100)

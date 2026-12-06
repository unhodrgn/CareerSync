"""PII-free AI telemetry: one log line per LLM call, per rules fallback and per LLM quote check.

A line holds only numbers and fixed names (feature, provider, model, outcome kind): never a prompt, an answer or an
error message, since a model's answer, and so an error about it, can quote CV lines (D65). Lines are `key=value`:

    ai_call feature=scoring provider=groq model=openai/gpt-oss-120b latency_ms=842 in_tokens=1200 out_tokens=180 cost_usd=0.000400 outcome=ok
    ai_fallback feature=scoring reason=llm_error
    ai_quotes feature=scoring returned=2 kept=1

The fallback rate and the dropped-quote rate per feature come from counting these lines. Cost is estimated only when
`LLM_INPUT_USD_PER_MTOK` and `LLM_OUTPUT_USD_PER_MTOK` (USD per million tokens) are set; otherwise it is `-`.
"""
import logging
import os
import sys
import time
from collections.abc import Iterator
from contextlib import contextmanager

log = logging.getLogger("careersync.ai.telemetry")
# Its own handler: the API process prints no INFO from app loggers, and the worker's root handler would print it twice
if not log.handlers:
    _handler = logging.StreamHandler(sys.stderr)
    _handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    log.addHandler(_handler)
log.setLevel(logging.INFO)
log.propagate = False

# The output schema each call site passes names its feature; an unknown schema logs its class name
FEATURES: dict[str, str] = {
    "RubricOut": "scoring",
    "CvProfile": "cv_structure",
    "JdAnalysis": "jd_analysis",
    "UniversalOutput": "jd_universal",
    "JdDraftLlmOut": "jd_draft",
    "CvReviewLlmOut": "cv_review",
    "InterviewLlmOut": "interview_questions",
    "RoadmapLlmOut": "roadmap",
    "_LlmResult": "verification",
    "TurnLlmOut": "interview_turn",
    "FeedbackLlmOut": "interview_feedback",
}


def feature_of(schema: type) -> str:
    name = getattr(schema, "__name__", type(schema).__name__)
    return FEATURES.get(name, name)


def _usd(raw: str | None) -> float | None:
    try:
        value = float(raw or "")
    except ValueError:
        return None
    return value if value >= 0 else None


def prices() -> tuple[float | None, float | None]:
    """(input, output) USD per million tokens from the environment; None when unset, invalid or negative."""
    return _usd(os.environ.get("LLM_INPUT_USD_PER_MTOK")), _usd(os.environ.get("LLM_OUTPUT_USD_PER_MTOK"))


def _cost(in_tokens: int | None, out_tokens: int | None) -> float | None:
    p_in, p_out = prices()
    if None in (in_tokens, out_tokens, p_in, p_out):
        return None
    return (in_tokens * p_in + out_tokens * p_out) / 1_000_000  # type: ignore[operator]


def _value(v: object) -> str:
    if v is None:
        return "-"
    if isinstance(v, float):
        return f"{v:.6f}"
    return str(v)


def _emit(event: str, **fields: object) -> None:
    log.info(" ".join([event, *(f"{k}={_value(v)}" for k, v in fields.items())]))


class Call:
    """Token usage of one call, filled in by the client when the provider reports it."""

    in_tokens: int | None = None
    out_tokens: int | None = None

    def usage(self, in_tokens: object, out_tokens: object) -> None:
        """Adds one response's tokens: a call that retried a bad output is billed for both responses."""
        if isinstance(in_tokens, int):
            self.in_tokens = (self.in_tokens or 0) + in_tokens
        if isinstance(out_tokens, int):
            self.out_tokens = (self.out_tokens or 0) + out_tokens


@contextmanager
def llm_call(schema: type, provider: str, model: str) -> Iterator[Call]:
    """Times one `complete_json` (retries included) and logs it; an error is logged by its `kind` only."""
    call = Call()
    start = time.monotonic()
    outcome = "ok"
    try:
        yield call
    except BaseException as e:
        outcome = getattr(e, "kind", "client_error")
        raise
    finally:
        _emit(
            "ai_call",
            feature=feature_of(schema),
            provider=provider,
            model=model,
            latency_ms=round((time.monotonic() - start) * 1000),
            in_tokens=call.in_tokens,
            out_tokens=call.out_tokens,
            cost_usd=_cost(call.in_tokens, call.out_tokens),
            outcome=outcome,
        )


def fallback(feature: str, reason: str) -> None:
    """The feature used its rules or retrieval path although an LLM is configured (`llm_error`, `no_verified_quote`, …)."""
    _emit("ai_fallback", feature=feature, reason=reason)


def quotes(feature: str, returned: int, kept: int) -> None:
    """Quotes an LLM answer gave and how many passed the check against the masked text (AI rule 4)."""
    _emit("ai_quotes", feature=feature, returned=returned, kept=kept)

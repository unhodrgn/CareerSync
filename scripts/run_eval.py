"""Offline scoring evaluation (3.4): runs data/eval/scoring_cases.json through production scoring and prints a report.

    python scripts/run_eval.py                          # rules mode (no LLM), configured embedding model
    python scripts/run_eval.py --mode llm --out r.json  # the real model (D112): needs AI_MODE=llm and a key
    python scripts/run_eval.py --baseline old.json      # also print the change from an earlier report
    python scripts/run_eval.py --mode llm --min-interval 7  # start LLM calls at least 7 s apart (free-tier rate limits)

Settings come from the environment and `.env` as for the backend (shell values win; CAREERSYNC_DOTENV=0 skips the
file). Set EMBEDDING_MODEL=hashing-ngram-v1 for a fast run without the e5 download. The report holds no CV text beyond
the synthetic cases' evidence quotes, and the key is never printed. pytest runs only the rules mode (ai/tests/test_eval.py).
"""
import argparse
import json
import os
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

from ai.embedding.model import get_embedder  # noqa: E402
from ai.embedding.skills import load_dictionary  # noqa: E402
from ai.eval.run import DEFAULT_CASES, compare, load_cases, run_eval  # noqa: E402
from ai.llm.client import ai_mode, get_llm_client  # noqa: E402


class _Paced:
    """Wraps an LLM client so calls start at least `interval` seconds apart, across the scoring threads."""

    # shortcut: paces each complete_json call, not the client's own retries inside it; pace those if 429s persist
    def __init__(self, llm, interval: float):
        self._llm, self._interval, self._lock, self._next = llm, interval, threading.Lock(), 0.0

    def complete_json(self, system, user, schema, max_tokens=4000):
        with self._lock:
            time.sleep(max(0.0, self._next - time.monotonic()))
            self._next = time.monotonic() + self._interval
        return self._llm.complete_json(system, user, schema, max_tokens=max_tokens)

    def __getattr__(self, name):
        return getattr(self._llm, name)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--mode", choices=("rules", "llm"), default="rules")
    parser.add_argument("--cases", type=Path, default=DEFAULT_CASES)
    parser.add_argument("--out", type=Path, help="write the full report (JSON) here")
    parser.add_argument("--baseline", type=Path, help="an earlier report to compare with")
    parser.add_argument("--min-interval", type=float, default=0.0, help="seconds between the starts of LLM calls")
    args = parser.parse_args(argv)

    if os.getenv("CAREERSYNC_DOTENV", "1") != "0":
        load_dotenv(ROOT / ".env", override=False)

    llm = None
    if args.mode == "llm":
        if ai_mode() != "llm":
            print("--mode llm needs AI_MODE=llm (and LLM_API_KEY) in the environment or .env", file=sys.stderr)
            return 2
        llm = get_llm_client()
        if args.min_interval > 0:
            llm = _Paced(llm, args.min_interval)

    today, cases, cases_hash = load_cases(args.cases)
    report = run_eval(cases, today=today, skills=load_dictionary(), embedder=get_embedder(), llm=llm, cases_hash=cases_hash)

    print(json.dumps(report["versions"], ensure_ascii=False))
    print(json.dumps(report["metrics"], ensure_ascii=False))
    for category, summary in report["by_category"].items():
        print(f"  {category}: {json.dumps(summary, ensure_ascii=False)}")
    for feature, usage in report["llm"].items():
        print(f"  llm {feature}: {json.dumps(usage)}")
    if args.baseline:
        print("\n".join(compare(report, json.loads(args.baseline.read_text(encoding="utf-8")))))
    if args.out:
        args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())

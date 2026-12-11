"""scripts/benchmark_zhilian.py on a tiny synthetic stand-in for dataset/ (the real dataset never enters tests)."""
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _script():
    spec = importlib.util.spec_from_file_location("benchmark_zhilian", ROOT / "scripts" / "benchmark_zhilian.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_auc_and_best_threshold():
    s = _script()
    assert s.auc([10, 20, 30, 40], [0, 0, 1, 1]) == 1.0
    assert s.auc([40, 30, 20, 10], [0, 0, 1, 1]) == 0.0
    assert s.auc([50, 50, 50, 50], [0, 1, 0, 1]) == 0.5
    assert s.auc([10, 30, 20, 40], [0, 0, 1, 1]) == 0.75
    assert s.auc([1, 2], [1, 1]) is None
    assert s.best_threshold([10, 20, 30, 40], [0, 0, 1, 1]) == (30, 1.0)


def test_sample_is_balanced_and_deterministic():
    s = _script()
    pairs = [{"id": i, "satisfied": int(i % 3 == 0)} for i in range(20)]
    picked = s.sample(pairs, 6)
    assert [p["id"] for p in picked] == [0, 3, 6, 1, 2, 4]
    assert s.sample(pairs, None) is pairs


def _dataset(tmp_path: Path) -> Path:
    pairs = [("u1", "j1", 1), ("u2", "j1", 0), ("u1", "j2", 0), ("u2", "j2", 1)]
    (tmp_path / "test_classification_data.jsonl").write_text(
        "\n".join(json.dumps({"user_id": u, "jd_no": j, "satisfied": y}) for u, j, y in pairs), encoding="utf-8"
    )
    texts = {
        "jd/j1": "## Job title\nBackend developer\n\n## Job description\nRequirements: Python, Django, PostgreSQL. 3 years of experience.",
        "jd/j2": "## Job title\nAccountant\n\n## Job description\nRequirements: bookkeeping, Excel, tax filing.",
        "cv/u1": "## Expected job type\nBackend developer\n\n## Work experience\nPython | Django | PostgreSQL | Docker",
        "cv/u2": "## Expected job type\nAccountant\n\n## Work experience\nbookkeeping | Excel | tax filing | audit",
    }
    for name, text in texts.items():
        path = tmp_path / "translated" / "en" / f"{name}.txt"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return tmp_path


def test_score_writes_a_rules_report_without_text(monkeypatch, tmp_path, capsys):
    monkeypatch.setenv("CAREERSYNC_DOTENV", "0")
    monkeypatch.setenv("EMBEDDING_MODEL", "hashing-ngram-v1")
    data = _dataset(tmp_path)
    out = tmp_path / "report.json"
    assert _script().main(["--data", str(data), "score", "--out", str(out)]) == 0
    report = json.loads(out.read_text(encoding="utf-8"))
    assert report["versions"]["mode"] == "rules"
    assert report["metrics"]["pairs"] == 4 and report["metrics"]["positives"] == 2
    assert 0 <= report["metrics"]["auc"] <= 1
    assert all(0 <= x["fit"] <= 100 and x["criteria"] for x in report["items"])
    assert "Django" not in out.read_text(encoding="utf-8")  # no CV or JD text in the report
    assert "auc" in capsys.readouterr().out


def test_score_refuses_missing_translations(monkeypatch, tmp_path, capsys):
    monkeypatch.setenv("CAREERSYNC_DOTENV", "0")
    data = _dataset(tmp_path)
    (data / "translated" / "en" / "cv" / "u2.txt").unlink()
    assert _script().main(["--data", str(data), "score"]) == 2
    assert "run translate first" in capsys.readouterr().err


def test_llm_commands_refuse_unless_ai_mode_is_llm(monkeypatch, tmp_path, capsys):
    monkeypatch.setenv("CAREERSYNC_DOTENV", "0")
    monkeypatch.setenv("AI_MODE", "rules")
    data = _dataset(tmp_path)
    assert _script().main(["--data", str(data), "translate"]) == 2
    assert _script().main(["--data", str(data), "score", "--mode", "llm"]) == 2
    assert capsys.readouterr().err.count("AI_MODE=llm") == 2

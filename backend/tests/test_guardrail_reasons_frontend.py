"""Every legal guardrail rule has its reason in every UI language (docs/DECISIONS.md D99): the job editor shows a
blocked criterion's reason from the locale files instead of the backend's English `reason`. `RULE_TEXT` in
CriterionRow.tsx maps each rule id of data/blocklist.yaml to `guardrail.<rule_id>`; a rule it leaves out is shown in
English. Like test_required_gate_frontend.py, this reads the frontend source."""
import re
from pathlib import Path

from app.services import criteria_service

SRC = Path(__file__).resolve().parents[2] / "frontend" / "src"
ROW = SRC / "pages" / "company" / "JobEditor" / "CriterionRow.tsx"
# Every file of i18n/ but index.ts is a locale (i18n/index.ts)
LOCALES = {p.name: p.read_text(encoding="utf-8") for p in sorted((SRC / "i18n").glob("*.ts")) if p.name != "index.ts"}
RULE_IDS = [rule.id for rule in criteria_service.blocklist().rules]


def test_every_rule_has_its_reason_in_every_locale_file():
    assert {"en.ts", "ko.ts", "vi.ts"} <= LOCALES.keys() and RULE_IDS
    missing = [
        f"{name}: 'guardrail.{rule_id}'"
        for name, text in LOCALES.items()
        for rule_id in RULE_IDS
        if f"'guardrail.{rule_id}':" not in text
    ]
    assert not missing, f"Add the reason of these blocklist rules to the locale files (D99): {missing}"


def test_the_job_editor_maps_every_rule_to_its_text():
    code = ROW.read_text(encoding="utf-8")
    missing = [
        rule_id
        for rule_id in RULE_IDS
        if not re.search(rf"""['"]?{re.escape(rule_id)}['"]?: 'guardrail\.{re.escape(rule_id)}',""", code)
    ]
    assert not missing, f"Map these blocklist rules in RULE_TEXT of {ROW.name}: {missing}"

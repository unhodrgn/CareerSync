"""The landing screenshot seed (scripts/seed_landing.py) builds valid data without touching a database."""
import importlib.util
import sys
from pathlib import Path

import pytest

_SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "seed_landing.py"


@pytest.fixture(scope="module")
def seed():
    spec = importlib.util.spec_from_file_location("seed_landing", _SCRIPT)
    module = importlib.util.module_from_spec(spec)
    sys.modules["seed_landing"] = module
    spec.loader.exec_module(module)
    return module


def test_every_job_has_criteria_weighing_100(seed):
    for job in [seed.FRONTEND, *seed.OTHER_JOBS, *seed.BRIGHTWAVE_JOBS]:
        assert sum(c.weight for c in job.criteria) == 100, job.title


def test_48_applicants_with_unique_english_or_korean_names(seed):
    people = seed.applicants()
    assert len(people) == seed.APPLICANTS == 48
    assert len({email for email, *_ in people}) == len({name for _, name, _, _ in people}) == 48
    first_names = set(seed.FIRST_EN) | set(seed.FIRST_KO) | {"Mina", "Jiho", "Sarah"}
    assert all(name.split()[0] in first_names for _, name, _, _ in people)
    assert seed.applicants() == people  # the same on every run


def test_every_cv_names_its_owner_and_reads_back_from_the_pdf(seed):
    for _, name, _, text in seed.applicants():
        assert text.startswith(f"Name: {name}\n")  # the display name is masked before any model call (AI rule 3)
        seed.cv_pdf(text)  # raises if a line does not read back


def test_the_named_candidates_carry_the_lines_the_landing_quotes(seed):
    en = (Path(__file__).resolve().parents[2] / "frontend" / "src" / "i18n" / "en.ts").read_text(encoding="utf-8")
    cvs = {name: text for _, name, _, text in seed.applicants()}
    for i, (name, _, _) in enumerate(seed.NAMED, 1):
        assert f"'landingSaas.preview.cand{i}.name': '{name}'" in en
    for i, quote in enumerate(["140k-line React codebase", "35% to 78%", "accessibility checks used by 5 product teams"], 1):
        assert quote in cvs[seed.NAMED[i - 1][0]]

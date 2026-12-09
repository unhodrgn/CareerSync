"""Every AI-written text exists in the three languages of D119, with the same placeholders, and no prompt keeps its
`{LANGUAGE}` slot unfilled."""
import importlib
import string
from pathlib import Path

import pytest

from ai.career import cv_review, interview, verification
from ai.career.interview import CriterionInfo, interview_rules
from ai.guardrails.blocklist import load_blocklist
from ai.lang import LANGUAGES, duration, say, written_in
from ai.parsing.extract import PROMPT_DIR, prompt
from ai.parsing.profile import CvProfile
from ai.tests.helpers import SAMPLE_CV

DATA = Path(__file__).resolve().parents[2] / "data"
BLOCKLISTS = [load_blocklist(DATA / "blocklist.yaml"), load_blocklist(DATA / "interview_blocklist.yaml")]
MODULES = [
    "ai.career.cv_review", "ai.career.roadmap", "ai.career.verification", "ai.jd.draft", "ai.parsing.extract",
    "ai.parsing.universal_jd", "ai.scoring.fit", "ai.scoring.gate", "ai.scoring.scorers",
    "ai.interview.rules", "ai.interview.plan", "ai.interview.feedback",
]


def _strings(value) -> list[str]:
    return [value] if isinstance(value, str) else [s for v in value for s in _strings(v)]


def _fields(value) -> set[str]:
    return {f for text in _strings(value) for _, f, _, _ in string.Formatter().parse(text) if f is not None}


@pytest.mark.parametrize("module", MODULES)
def test_every_text_has_the_three_languages_and_the_same_placeholders(module):
    texts = importlib.import_module(module).TEXTS
    assert texts
    for key, by_language in texts.items():
        assert set(by_language) == set(LANGUAGES), (module, key)
        assert all(_strings(v) and all(s.strip() for s in _strings(v)) for v in by_language.values()), (module, key)
        assert _fields(by_language["ko"]) == _fields(by_language["en"]) == _fields(by_language["vi"]), (module, key)


def test_the_template_question_banks_match_across_languages():
    for table in (interview._BY_CATEGORY, interview._TIPS_BY_DEPTH, interview._TIPS_EXPERIENCE, interview._GENERAL):
        assert set(table) == set(LANGUAGES)
    en = interview._BY_CATEGORY["en"]
    for language in LANGUAGES:
        bank = interview._BY_CATEGORY[language]
        assert bank.keys() == en.keys() and all(bank[c].keys() == en[c].keys() for c in en)
        for c in en:
            for d in en[c]:
                assert _fields(bank[c][d]) == _fields(en[c][d]), (language, c, d)
        assert interview._TIPS_BY_DEPTH[language].keys() == interview._TIPS_BY_DEPTH["en"].keys()


@pytest.mark.parametrize("language", LANGUAGES)
def test_no_template_question_is_dropped_by_the_blocklists_in_any_language(language):
    criteria = [CriterionInfo(i, name, cat) for i, (name, cat) in enumerate(
        [("Java", "skill"), ("API", "experience"), ("REST API", "project"), ("AWS SAA", "certificate"), ("CS", "education"), ("Teamwork", "other")], 1
    )]
    expected = len(criteria) * 3 + len(interview._GENERAL[language])
    assert len(interview_rules(criteria, BLOCKLISTS, language=language)) == expected


def test_rules_text_follows_the_language():
    vi = interview_rules([CriterionInfo(1, "Java", "skill")], BLOCKLISTS, depths=(1,), language="vi")
    assert vi[0].question == "Khái niệm cốt lõi của Java là gì, và vì sao nó được dùng?"
    assert interview_rules([], BLOCKLISTS, language="ko")[0].question == "이 회사와 직무에 지원하게 된 계기는 무엇인가요?"
    assert interview_rules([], BLOCKLISTS, language="xx") == interview_rules([], BLOCKLISTS)  # unknown: English

    review = cv_review.review_rules("Hello", CvProfile(), _NoSkills(), "2026-12", "ko")
    assert {i.title for i in review.improvements} >= {"'경력' 제목 없음", "'프로젝트' 제목 없음", "'학력' 제목 없음"}

    item = (CriterionInfo(1, "Spring", "skill"), "Spring API 성능 개선")
    question = verification._rules([item], "vi")[0]
    assert question.question.startswith("Với Spring,") and question.check_points[0] == "Chỉ số/công cụ đo trước và sau thay đổi"


def test_duration_and_say():
    assert [duration(14, x) for x in LANGUAGES] == ["1 year 2 months", "1년 2개월", "1 năm 2 tháng"]
    assert duration(24, "vi") == "2 năm" and duration(5) == "5 months"
    assert say({"en": "{n} x", "ko": "{n} 개", "vi": "{n} cái"}, "xx", n=2) == "2 x"


@pytest.mark.parametrize("language", LANGUAGES)
def test_every_prompt_names_its_output_language(language):
    names = sorted(p.name for p in PROMPT_DIR.glob("*.md"))
    assert names
    for name in names:
        assert "{LANGUAGE}" in (PROMPT_DIR / name).read_text(encoding="utf-8"), name
        filled = prompt(name, language)
        assert "{LANGUAGE}" not in filled, name
        assert {"en": "English", "ko": "Korean", "vi": "Vietnamese"}[language] in filled, name


def test_the_sample_cv_review_is_complete_in_every_language():
    from ai.tests.helpers import SKILLS

    by_language = {x: cv_review.review_rules(SAMPLE_CV, CvProfile(), SKILLS, "2026-12", x) for x in LANGUAGES}
    sizes = {x: (len(r.strengths), len(r.improvements)) for x, r in by_language.items()}
    assert len(set(sizes.values())) == 1, sizes  # the same findings, only the words differ


class _NoSkills:
    def lines_mentioning(self, *_):
        return []

    def find_in_text(self, *_):
        return []

    def find_certificates(self, *_):
        return []


# ── Output language check (written_in) ──
KO = "Kubernetes 클러스터를 운영하면서 장애를 어떻게 해결했는지 설명해 주세요."
VI = "Hãy mô tả cách bạn vận hành cụm Kubernetes và xử lý sự cố."
EN = "Describe how you ran the Kubernetes cluster and handled incidents."


@pytest.mark.parametrize(("text", "language"), [(KO, "ko"), (VI, "vi"), (EN, "en")])
def test_written_in_accepts_text_in_its_language(text, language):
    assert written_in(text, language)


@pytest.mark.parametrize(("text", "language"), [(EN, "ko"), (VI, "ko"), (KO, "vi"), (EN, "vi"), (KO, "en"), (VI, "en")])
def test_written_in_refuses_text_in_another_language(text, language):
    assert not written_in(text, language)


def test_written_in_lets_names_and_terms_in_another_script_pass_and_skips_text_too_short_to_judge():
    assert written_in("Tell me about the payment service you built at 네이버 with NestJS and PostgreSQL.", "en")
    assert written_in("NestJS, PostgreSQL", "ko") and written_in("Docker", "vi")  # too short to judge
    assert written_in([KO, "AWS ECS Fargate Terraform"], "ko")  # judged on the whole answer, not on each part

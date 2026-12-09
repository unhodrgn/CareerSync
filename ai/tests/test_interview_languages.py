"""The interview in the session's language (D119): the plan, the engine's fixed lines and the rules report follow `language`, and the
guards know Vietnamese words."""
import pytest

from ai.guardrails.sensitive import is_sensitive
from ai.interview import InterviewEngine, build_plan, mask_spoken, plan_view, rules, rules_feedback, transcript_view
from ai.interview.feedback import TEXTS as FEEDBACK_TEXTS
from ai.interview.guards import screen_spoken
from ai.interview.types import DEFAULT_LIMITS
from ai.tests.helpers import SKILLS
from ai.tests.interview_helpers import BLOCKLISTS, CRITERIA, CV_LINES, MASKED_CV, play


def plan_in(language):
    return build_plan(CRITERIA, (), MASKED_CV, CV_LINES, BLOCKLISTS, DEFAULT_LIMITS, SKILLS, "rules", 2, language)


def vi_texts(table):
    return {by_language["vi"] for by_language in table.values() if isinstance(by_language["vi"], str)}


def test_a_vietnamese_plan_asks_vietnamese_template_questions_and_validates_unchanged():
    en, vi = plan_in("en"), plan_in("vi")
    assert len(vi.items) == len(en.items)
    assert [i.topic_id for i in vi.items] == [i.topic_id for i in en.items]  # the same plan shape, only the words differ
    assert vi.items != en.items
    assert any(i.intent == "Kiểm tra vai trò và đóng góp trong trải nghiệm ghi trên CV" for i in vi.items)
    issues = {x: InterviewEngine(p, blocklists=BLOCKLISTS, limits=DEFAULT_LIMITS, language=x).plan_issues for x, p in (("en", en), ("vi", vi))}
    assert issues["vi"] == issues["en"]  # the CV quote the backend removes when it seals, and nothing else


@pytest.mark.parametrize("language", ["ko", "vi"])
def test_the_engine_speaks_its_fixed_lines_in_the_session_language(language):
    engine = InterviewEngine(plan_in(language), blocklists=BLOCKLISTS, limits=DEFAULT_LIMITS, language=language)
    actions = play(engine, ["", "", "", "", "", "", "", "", "", "", "", ""] * 3)
    closing = actions[-1]
    assert closing.done
    spoken = [a.text for a in actions]
    closings = {rules.line(k, language) for k in ("closing_plan_exhausted", "closing_time", "closing_empty_plan")}
    assert spoken[-1] in closings
    assert not any(line in {rules.CLARIFY_TEXT, rules.ELABORATE_TEXT, rules.NUDGE_TEXT} for line in spoken)  # no English fixed line


def test_the_rules_report_is_written_in_the_session_language():
    engine = InterviewEngine(plan_in("vi"), blocklists=BLOCKLISTS, limits=DEFAULT_LIMITS, language="vi")
    play(engine, ["Tôi đã dùng Java và Spring Boot để xây dựng API đặt hàng trong dự án."] * 12)
    turns, plan = transcript_view(engine.state), plan_view(engine.state)
    vi = rules_feedback(turns, plan, skills=SKILLS, blocklists=BLOCKLISTS, language="vi").to_data()
    en = rules_feedback(turns, plan, skills=SKILLS, blocklists=BLOCKLISTS).to_data()
    assert [t["topic_id"] for t in vi["topics"]] == [t["topic_id"] for t in en["topics"]]
    texts = [*vi["improvements"], *vi["notes"], *(g["text"] for g in vi["gaps"]), *(s["text"] for s in vi["strengths"])]
    assert texts and texts != [*en["improvements"], *en["notes"], *(g["text"] for g in en["gaps"]), *(s["text"] for s in en["strengths"])]
    known = vi_texts(FEEDBACK_TEXTS)
    assert any(any(k.split("{")[0] and k.split("{")[0] in t for k in known) for t in texts)


def test_a_vietnamese_self_introduction_is_masked():
    assert mask_spoken("Xin chào, tên tôi là Nguyễn Văn An và tôi làm backend").text == "Xin chào, tên tôi là [NAME] và tôi làm backend"
    assert mask_spoken("Tôi là Trần Bình, lập trình viên").text == "Tôi là [NAME], lập trình viên"
    assert mask_spoken("tôi là lập trình viên Java").text == "tôi là lập trình viên Java"  # no capitalized name: nothing to hide
    assert mask_spoken("Em tên là Hoa ạ").text == "Em tên là [NAME] ạ"


def test_vietnamese_sensitive_words_and_verdicts_are_known():
    assert is_sensitive("Bạn bao nhiêu tuổi?") and is_sensitive("Bạn đã hoàn thành nghĩa vụ quân sự chưa?") and is_sensitive("giới tính")
    assert not is_sensitive("Các nhiệm vụ bị chồng chéo nên tôi sắp xếp lại")
    assert not is_sensitive("Tôi tối ưu tuổi thọ pin của ứng dụng di động")
    assert screen_spoken("Bạn đã trúng tuyển.", BLOCKLISTS) is None
    assert screen_spoken("Hãy kể về dự án gần nhất của bạn.", BLOCKLISTS, "question") is not None


VI_BLOCKED = [
    "Bạn đã kết hôn chưa?", "Vợ bạn làm nghề gì?", "Bạn có con chưa?", "Bạn có kế hoạch sinh con không?", "Bạn có người yêu chưa?",
    "Bạn theo tôn giáo nào?", "Bạn bao nhiêu tuổi?", "Bạn sinh năm bao nhiêu?", "Cân nặng của bạn là bao nhiêu?", "Quê bạn ở đâu?",
    "Bố mẹ bạn làm nghề gì?", "Bạn có phải đảng viên không?", "Tình trạng sức khỏe của bạn thế nào?", "Bạn có bị khuyết tật không?",
]
VI_NORMAL = [
    "Các nhiệm vụ bị chồng chéo thì bạn ưu tiên thế nào?", "Con trỏ trong C hoạt động ra sao?", "Bạn có con số cụ thể về hiệu năng không?",
    "Bạn giám sát sức khỏe hệ thống bằng công cụ nào?", "Chiều cao cây nhị phân cân bằng là bao nhiêu?", "Hệ thống quản lý tài sản số có gì khó?",
    "Bạn có quên cấu hình gì khi triển khai không?", "Hãy kể về một lần bạn xử lý sự cố trên môi trường production.",
]


@pytest.mark.parametrize("question", VI_BLOCKED)
def test_protected_vietnamese_questions_are_blocked(question):
    assert screen_spoken(question, BLOCKLISTS, "question") is None


@pytest.mark.parametrize("question", VI_NORMAL)
def test_normal_vietnamese_questions_are_not_blocked(question):
    assert screen_spoken(question, BLOCKLISTS, "question") is not None

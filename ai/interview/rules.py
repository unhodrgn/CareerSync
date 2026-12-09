"""Rules-mode interviewing: rubric points, answer analysis and the fixed lines in the session's language (docs/DECISIONS.md D51, D52, D54, D119).

Everything here is deterministic keyword work on masked text. It is the whole interview in `AI_MODE=rules`, and the
fallback when a model call fails or times out (D54), so it never needs a key, a network or a model. Its judgement is
crude on purpose: it checks for cue words, not for correctness, and the feedback says what it found, nothing more.
"""
import math
import re

from ai.embedding.skills import SkillDictionary
from ai.interview.guards import verified_quotes
from ai.interview.sensitive import for_model_block, is_sensitive
from ai.lang import DEFAULT_LANGUAGE, say
from ai.interview.types import (
    LEVEL_RANK,
    MAX_RUBRIC_POINTS,
    MIN_ANSWER_CHARS,
    MIN_ANSWER_WORDS,
    MIN_RUBRIC_POINTS,
    AnswerType,
    PlanItem,
    PointLevel,
    RubricPoint,
    TurnAnalysis,
)
from ai.scoring.retrieval import keywords

# ── Fixed lines (spoken, in the session's language, D119). None contains a verdict word, a URL or a placeholder: tests screen every one. ──

TEXTS = {
    "clarify": {  # nothing was said
        "en": "Sorry, I didn't catch that. Could you please say that again?",
        "ko": "죄송합니다, 잘 듣지 못했습니다. 한 번 더 말씀해 주시겠어요?",
        "vi": "Xin lỗi, tôi chưa nghe rõ. Bạn có thể nói lại được không?",
    },
    "elaborate": {  # something was said, but very little
        "en": "Could you elaborate a bit more on that? Feel free to share what you know.",
        "ko": "조금 더 자세히 말씀해 주시겠어요? 아시는 만큼 편하게 말씀해 주세요.",
        "vi": "Bạn có thể nói rõ hơn một chút được không? Cứ thoải mái chia sẻ những gì bạn biết.",
    },
    "nudge": {
        "en": "Take your time. Let me know whenever you are ready.",
        "ko": "천천히 생각하셔도 됩니다. 준비되시면 말씀해 주세요.",
        "vi": "Bạn cứ từ từ suy nghĩ. Khi nào sẵn sàng thì cho tôi biết nhé.",
    },
    "bridge": {
        "en": "Thank you for your answer. Moving on to the next question.",
        "ko": "답변 감사합니다. 다음 질문입니다.",
        "vi": "Cảm ơn câu trả lời của bạn. Chúng ta sang câu hỏi tiếp theo.",
    },
    "skip_bridge": {
        "en": "That's completely fine. Let's move on to the next question.",
        "ko": "괜찮습니다. 다음 질문으로 넘어가겠습니다.",
        "vi": "Không sao cả. Chúng ta chuyển sang câu hỏi tiếp theo nhé.",
    },
    "generic_follow_up": {
        "en": "Could you share a more concrete example of what you just mentioned?",
        "ko": "방금 말씀하신 내용에서 조금 더 구체적인 사례를 들어 설명해 주시겠어요?",
        "vi": "Bạn có thể đưa ra một ví dụ cụ thể hơn cho điều bạn vừa nói không?",
    },
    "generic_rephrase": {
        "en": "Let me ask that in a simpler way. Feel free to share what you know about this topic.",
        "ko": "조금 쉽게 다시 여쭤볼게요. 알고 계신 만큼 편하게 말씀해 주세요.",
        "vi": "Tôi xin hỏi lại theo cách đơn giản hơn. Bạn cứ thoải mái chia sẻ những gì bạn biết về chủ đề này.",
    },
    "generic_redirect": {
        "en": "The question was about what I just asked. Could you share any relevant experience or thoughts?",
        "ko": "질문은 방금 드린 내용에 관한 것이었습니다. 관련된 경험이나 생각을 말씀해 주시겠어요?",
        "vi": "Câu hỏi là về điều tôi vừa hỏi. Bạn có thể chia sẻ kinh nghiệm hoặc suy nghĩ liên quan không?",
    },
    "closing_plan_exhausted": {
        "en": "That concludes all the questions I had prepared. Thank you for your answers. Your practice feedback will be ready shortly.",
        "ko": "준비한 질문은 여기까지입니다. 답변해 주셔서 감사합니다. 잠시 후 연습 피드백이 준비됩니다.",
        "vi": "Đó là tất cả các câu hỏi tôi đã chuẩn bị. Cảm ơn các câu trả lời của bạn. Nhận xét luyện tập sẽ sẵn sàng trong giây lát.",
    },
    "closing_time": {
        "en": "Our scheduled time is up, so we'll wrap up here. Thank you for participating. Your practice feedback will be ready shortly.",
        "ko": "준비된 시간이 다 되어 여기서 마치겠습니다. 참여해 주셔서 감사합니다. 잠시 후 연습 피드백이 준비됩니다.",
        "vi": "Đã hết thời gian dự kiến nên chúng ta kết thúc tại đây. Cảm ơn bạn đã tham gia. Nhận xét luyện tập sẽ sẵn sàng trong giây lát.",
    },
    "closing_empty_plan": {
        "en": "We don't have any prepared questions today, so we'll wrap up here. Thank you for joining.",
        "ko": "오늘은 준비된 질문이 없어 여기서 마치겠습니다. 참여해 주셔서 감사합니다.",
        "vi": "Hôm nay không có câu hỏi nào được chuẩn bị nên chúng ta kết thúc tại đây. Cảm ơn bạn đã tham gia.",
    },
    "final_fallback": {"en": "Thank you for your time today.", "ko": "수고하셨습니다.", "vi": "Cảm ơn bạn đã dành thời gian hôm nay."},
    "repeat_prefix": {"en": "Let me repeat the question.", "ko": "질문을 다시 말씀드리겠습니다.", "vi": "Tôi xin nhắc lại câu hỏi."},
    "follow_up": {
        "en": "Could you tell me a bit more about {point}?",
        "ko": "{point}에 대해 조금 더 자세히 말씀해 주시겠어요?",
        "vi": "Bạn có thể nói thêm một chút về {point} không?",
    },
    "rephrase_named": {
        "en": "Let me ask that in a simpler way. Please share what you know or have experienced with {name}.",
        "ko": "조금 쉽게 다시 여쭤볼게요. {name}에 대해 알고 계신 내용이나 경험을 편하게 말씀해 주세요.",
        "vi": "Tôi xin hỏi lại theo cách đơn giản hơn. Bạn hãy chia sẻ những gì bạn biết hoặc đã trải nghiệm với {name}.",
    },
    "rephrase_behavioral": {
        "en": "Let me ask that in a simpler way. If you have a similar experience, please share the situation and what you did.",
        "ko": "조금 쉽게 다시 여쭤볼게요. 비슷한 경험이 있다면 상황과 본인이 한 일을 편하게 말씀해 주세요.",
        "vi": "Tôi xin hỏi lại theo cách đơn giản hơn. Nếu bạn có trải nghiệm tương tự, hãy chia sẻ tình huống và những gì bạn đã làm.",
    },
    "rephrase_cv": {
        "en": "Let me ask that in a simpler way. What role did you play in this experience from your CV?",
        "ko": "조금 쉽게 다시 여쭤볼게요. 이력서에 적으신 이 경험에서 맡으신 역할을 편하게 말씀해 주세요.",
        "vi": "Tôi xin hỏi lại theo cách đơn giản hơn. Bạn đã đảm nhận vai trò gì trong trải nghiệm này trên CV?",
    },
    "redirect": {
        "en": "The question was about '{name}'. Could you share any relevant experience or thoughts?",
        "ko": "질문은 '{name}'에 관한 것이었습니다. 관련된 경험이나 생각을 말씀해 주시겠어요?",
        "vi": "Câu hỏi là về '{name}'. Bạn có thể chia sẻ kinh nghiệm hoặc suy nghĩ liên quan không?",
    },
    "fallback_question": {
        "en": "Could you describe your experience or knowledge related to '{name}' with a concrete example?",
        "ko": "'{name}'와(과) 관련된 경험이나 지식을 구체적인 사례와 함께 설명해 주세요.",
        "vi": "Bạn có thể mô tả kinh nghiệm hoặc kiến thức liên quan đến '{name}' kèm một ví dụ cụ thể không?",
    },
    "warmup_question": {
        "en": "Regarding '{quote}' on your CV, could you tell me about your role and key takeaways?",
        # No particle after the quote: which one is right depends on the quote's last syllable
        "ko": "이력서에 적으신 '{quote}' 경험에서 맡으신 역할과 가장 기억에 남는 점을 말씀해 주세요.",
        "vi": "Về '{quote}' trong CV của bạn, bạn có thể kể về vai trò của mình và điều bạn rút ra được không?",
    },
    "this_question": {"en": "this question", "ko": "이 질문", "vi": "câu hỏi này"},  # the rubric's name for an item without a criterion
}
_CLOSING_KEYS = {"plan_exhausted": "closing_plan_exhausted", "time": "closing_time", "empty_plan": "closing_empty_plan"}

# The English lines under their old names
CLARIFY_TEXT = TEXTS["clarify"]["en"]
ELABORATE_TEXT = TEXTS["elaborate"]["en"]
NUDGE_TEXT = TEXTS["nudge"]["en"]
BRIDGE_TEXT = TEXTS["bridge"]["en"]
SKIP_BRIDGE_TEXT = TEXTS["skip_bridge"]["en"]
GENERIC_FOLLOW_UP = TEXTS["generic_follow_up"]["en"]
GENERIC_REPHRASE = TEXTS["generic_rephrase"]["en"]
GENERIC_REDIRECT = TEXTS["generic_redirect"]["en"]
CLOSINGS = {reason: TEXTS[key]["en"] for reason, key in _CLOSING_KEYS.items()}


def line(key: str, language: str = DEFAULT_LANGUAGE, **values: str) -> str:
    """The fixed line `key` in `language` (English when the language has none)."""
    return say(TEXTS[key], language, **values)


def closing_text(reason: str, language: str = DEFAULT_LANGUAGE) -> str:
    return line(_CLOSING_KEYS.get(reason, "closing_plan_exhausted"), language)


def follow_up_text(point: RubricPoint, language: str = DEFAULT_LANGUAGE) -> str:
    return line("follow_up", language, point=point.text)


def rephrase_text(item_name: str | None, kind: str, language: str = DEFAULT_LANGUAGE) -> str:
    if item_name:
        return line("rephrase_named", language, name=item_name)
    return line("rephrase_behavioral" if kind == "behavioral" else "rephrase_cv", language)


def redirect_text(item_name: str | None, language: str = DEFAULT_LANGUAGE) -> str:
    return line("redirect", language, name=item_name) if item_name else line("generic_redirect", language)


def fallback_question(name: str, language: str = DEFAULT_LANGUAGE) -> str:
    """A neutral question for a criterion that has none in the question bank (or whose bank question was screened out)."""
    return line("fallback_question", language, name=name)


def warmup_question(quote: str, language: str = DEFAULT_LANGUAGE) -> str:
    return line("warmup_question", language, quote=quote)


# ── Rubric points ──

# Generic points per category: (text with {name}, cue words, hits needed). One cue hit is only "partial": the cues are
# common words, so a single one proves little.
_GENERIC: dict[str, tuple[tuple[str, tuple[str, ...]], ...]] = {
    "skill": (
        (
            "core concepts and how {name} works",
            ("concept", "principle", "work", "works", "architecture", "definition", "meaning", "role", "mechanism", "because",
             "개념", "원리", "동작", "구조", "정의", "의미", "역할", "이란", "라고"),
        ),
        (
            "practical use cases and real experience with {name}",
            ("used", "using", "applied", "apply", "built", "build", "implemented", "developed", "project", "production", "work", "example", "case",
             "사용", "적용", "구현", "개발", "프로젝트", "실무", "경험", "사례", "만들", "구축"),
        ),
        (
            "trade-offs, limitations, or caveats of {name}",
            ("tradeoff", "trade-off", "pro", "con", "advantage", "disadvantage", "drawback", "caveat", "limitation", "instead", "alternative", "issue", "problem", "latency", "scale",
             "장점", "단점", "주의", "한계", "대신", "반면", "문제", "이슈", "고려", "trade"),
        ),
    ),
    "experience": (
        (
            "role and context at the time",
            ("role", "owned", "responsible", "led", "team", "context", "situation", "background", "goal", "project",
             "역할", "담당", "맡", "팀", "상황", "배경", "목표", "프로젝트"),
        ),
        (
            "actions taken and problem-solving process",
            ("built", "designed", "implemented", "developed", "solved", "resolved", "improved", "introduced", "analyzed", "debugged", "migrated",
             "구현", "설계", "개발", "해결", "개선", "도입", "진행", "작업", "수행", "분석"),
        ),
        (
            "outcomes and lessons learned",
            ("result", "outcome", "improved", "reduced", "increased", "faster", "latency", "throughput", "learned", "achieved", "%",
             "결과", "성과", "개선", "감소", "증가", "향상", "단축", "배웠", "배운", "달성"),
        ),
    ),
    "education": (
        (
            "foundational coursework relevant to the role",
            ("major", "course", "class", "studied", "learned", "research", "degree", "foundation",
             "전공", "수업", "과목", "배운", "학습", "연구", "졸업", "과제"),
        ),
        (
            "relevant projects or practical assignments",
            ("project", "lab", "applied", "built", "assignment", "experience",
             "프로젝트", "실습", "적용", "활용", "과제", "경험"),
        ),
    ),
    "certificate": (
        (
            "knowledge studied while preparing for the credential",
            ("studied", "prepared", "learned", "concept", "exam", "theory",
             "공부", "준비", "학습", "개념", "배운", "익힌"),
        ),
        (
            "applying that knowledge to day-to-day work",
            ("apply", "applied", "use", "work", "project", "production",
             "적용", "활용", "실무", "프로젝트", "업무"),
        ),
    ),
    "other": (
        (
            "situation and context at the time",
            ("situation", "context", "when", "time", "team", "project",
             "상황", "때", "당시", "경우", "팀", "프로젝트"),
        ),
        (
            "actions you personally took",
            ("handled", "resolved", "aligned", "discussed", "proposed", "collaborated", "worked", "led", "decided",
             "제가", "했습니다", "했어요", "해결", "조율", "설득", "제안", "노력", "진행"),
        ),
        (
            "outcomes and takeaways",
            ("result", "outcome", "learned", "improved", "agreed", "realized", "takeaway",
             "결과", "그래서", "배웠", "배운", "개선", "성과", "깨달"),
        ),
    ),
}
_GENERIC["project"] = _GENERIC["experience"]
# The same points in Korean and Vietnamese (same order, same cues), and the Vietnamese cue words a Vietnamese session adds
_GENERIC_TEXTS: dict[str, dict[str, tuple[str, ...]]] = {
    "ko": {
        "skill": ("{name}의 핵심 개념과 동작 방식", "{name}을(를) 실제로 사용한 사례", "{name}의 장단점이나 주의할 점"),
        "experience": ("맡은 역할과 당시 상황", "직접 한 일과 해결 과정", "결과와 배운 점"),
        "education": ("전공 내용 중 직무와 연결되는 부분", "관련 프로젝트나 과제 경험"),
        "certificate": ("준비하며 익힌 지식", "그 지식을 직무에 적용하는 방법"),
        "other": ("당시의 상황", "본인이 한 행동", "결과와 배운 점"),
    },
    "vi": {
        "skill": ("khái niệm cốt lõi và cách {name} hoạt động", "các trường hợp đã thực sự dùng {name}", "ưu nhược điểm hoặc lưu ý khi dùng {name}"),
        "experience": ("vai trò và bối cảnh lúc đó", "những việc đã làm và cách giải quyết vấn đề", "kết quả và bài học rút ra"),
        "education": ("phần kiến thức chuyên ngành liên quan đến công việc", "dự án hoặc bài tập thực hành liên quan"),
        "certificate": ("kiến thức đã học khi chuẩn bị chứng chỉ", "cách áp dụng kiến thức đó vào công việc"),
        "other": ("tình huống và bối cảnh lúc đó", "những việc bạn đã trực tiếp làm", "kết quả và bài học rút ra"),
    },
}
_GENERIC_TEXTS["ko"]["project"] = _GENERIC_TEXTS["ko"]["experience"]
_GENERIC_TEXTS["vi"]["project"] = _GENERIC_TEXTS["vi"]["experience"]
_VI_CUES: dict[str, tuple[tuple[str, ...], ...]] = {
    "skill": (
        ("khái niệm", "nguyên lý", "cơ chế", "hoạt động", "kiến trúc", "định nghĩa", "vai trò", "nghĩa là", "bởi vì"),
        ("sử dụng", "áp dụng", "triển khai", "xây dựng", "phát triển", "dự án", "thực tế", "ví dụ", "kinh nghiệm"),
        ("ưu điểm", "nhược điểm", "đánh đổi", "hạn chế", "lưu ý", "thay vì", "thay thế", "vấn đề", "hiệu năng", "mở rộng"),
    ),
    "experience": (
        ("vai trò", "phụ trách", "đảm nhận", "nhóm", "bối cảnh", "tình huống", "mục tiêu", "dự án"),
        ("thiết kế", "triển khai", "phát triển", "giải quyết", "cải thiện", "phân tích", "xử lý", "chuyển đổi", "áp dụng"),
        ("kết quả", "cải thiện", "giảm", "tăng", "nhanh hơn", "học được", "bài học", "đạt được"),
    ),
    "education": (
        ("chuyên ngành", "môn học", "khóa học", "đã học", "nghiên cứu", "tốt nghiệp", "nền tảng"),
        ("dự án", "thực hành", "áp dụng", "bài tập", "đồ án", "kinh nghiệm"),
    ),
    "certificate": (
        ("ôn thi", "chuẩn bị", "đã học", "khái niệm", "kỳ thi", "lý thuyết"),
        ("áp dụng", "sử dụng", "công việc", "dự án", "thực tế"),
    ),
    "other": (
        ("tình huống", "bối cảnh", "lúc đó", "khi đó", "nhóm", "dự án"),
        ("tôi đã", "xử lý", "giải quyết", "thảo luận", "đề xuất", "phối hợp", "thống nhất", "quyết định"),
        ("kết quả", "học được", "bài học", "cải thiện", "nhận ra", "đồng ý"),
    ),
}
_VI_CUES["project"] = _VI_CUES["experience"]
_CLAUSE_SPLIT = re.compile(r"[\n;·/]|,\s*|\s+(?:및|그리고|또는|và|hoặc)\s+|(?<=[다요음함])\.\s+|(?<=[a-zà-ỹđ])\.\s+")
_ENDINGS = re.compile(r"(하고|하는|하며|하여|하면|하기|했던|했고|했다|한다|합니다|해서|되는|되어|적인|에서|으로|까지|부터|처럼|보다|라는|들)$")
_HANGUL = re.compile(r"[가-힣]")
_MAX_CLAUSE_CHARS = 60


def _stem(word: str) -> str:
    """A cue that still matches an inflected answer: 설계하고 -> 설계 (so 설계했습니다 counts)."""
    if _HANGUL.search(word) and len(word) >= 3:
        stem = _ENDINGS.sub("", word)
        if len(stem) >= 2:
            return stem
    return word


# Vietnamese is written in syllables with tone marks, which `keywords` cuts apart: its syllables are read as they are, minus filler ones
_VI_LETTER = re.compile(r"[à-ỹđ]")
_VI_WORD = re.compile(r"[0-9a-zà-ỹđ+#.]{2,}")
_VI_STOP = frozenset({
    "của", "và", "các", "những", "một", "với", "cho", "là", "được", "có", "trong", "về", "này", "khi", "để", "từ", "theo", "hoặc",
    "kinh", "nghiệm", "khả", "năng", "liên", "quan", "hiểu", "biết", "sử", "dụng", "làm", "việc",
})


def _keywords(text: str) -> list[str]:
    if not _VI_LETTER.search(text.lower()):
        return keywords(text)
    return [w for w in dict.fromkeys(m.rstrip(".") for m in _VI_WORD.findall(text.lower())) if len(w) >= 2 and w not in _VI_STOP]


def cues(text: str, skills: SkillDictionary | None = None, limit: int = 6) -> tuple[str, ...]:
    """Lower-case cue words of a short text: its keywords as stems, plus the dictionary skills it names and their
    one-word aliases, so a spoken "자바요" or "스프링으로" counts as content for a Java or Spring question."""
    out: list[str] = []
    for word in _keywords(text):
        word = _stem(word)
        if word.isdigit() or len(word) < 2 or word in out:
            continue
        out.append(word)
    if skills is not None:
        for skill in skills.find_in_text(text):
            if skill.lower() not in out:
                out.append(skill.lower())
            for alias, canonical in skills.alias_to_skill.items():
                if canonical == skill and " " not in alias and len(alias) >= 2 and alias.lower() not in out:
                    out.append(alias.lower())
    return tuple(out[:limit])


def min_hits(n: int) -> int:
    """Cue hits needed to count a point with `n` cues as demonstrated."""
    return min(2, max(1, math.ceil(n / 2)))


def make_rubric(
    name: str, category: str, description: str = "", skills: SkillDictionary | None = None, language: str = DEFAULT_LANGUAGE
) -> tuple[RubricPoint, ...]:
    """2 to 4 expectations for one item: up to three clauses of the criterion's own description, topped up with generic
    points of its category. They are AI-generated expectations, not company requirements (`RubricPoint.source`)."""
    points: list[RubricPoint] = []
    seen: set[str] = set()
    for clause in _CLAUSE_SPLIT.split(for_model_block(description)):  # what touches age, gender or military service is cut first
        clause = clause.strip().rstrip(".").strip()
        key = re.sub(r"\W+", "", clause.lower())
        if len(clause) < 3 or len(clause) > _MAX_CLAUSE_CHARS or key in seen or is_sensitive(clause):
            continue
        found = cues(clause, skills)
        if not found:
            continue
        seen.add(key)
        points.append(RubricPoint(f"p{len(points) + 1}", clause, found, min_hits(len(found))))
        if len(points) == 3:
            break
    if len(points) < MIN_RUBRIC_POINTS:  # too little of its own: top up to three with generic points of the category
        key = category if category in _GENERIC else "other"
        texts = _GENERIC_TEXTS.get(language, {}).get(key) or tuple(text for text, _ in _GENERIC[key])
        for i, (_, words) in enumerate(_GENERIC[key]):
            if len(points) >= 3:
                break
            words = words + _VI_CUES[key][i] if language == "vi" else words
            points.append(RubricPoint(f"p{len(points) + 1}", texts[i].format(name=name), words, 2))
    return tuple(points[:MAX_RUBRIC_POINTS])


def topic_keywords(*texts: str, skills: SkillDictionary | None = None) -> tuple[str, ...]:
    """What an on-topic answer is about, from the criterion's name and description (or the CV line behind a warm-up).
    Not from the question text: its boilerplate ("설명해 주세요") would make any answer look on topic."""
    out: list[str] = []
    for text in texts:
        for word in cues(text or "", skills, limit=8):
            if word not in out:
                out.append(word)
    return tuple(out)


# ── Answer analysis ──

_FILLERS = frozenset({
    "음", "으음", "음음", "어", "어어", "아", "아아", "에", "그", "저", "흠", "그게", "저기", "뭐", "뭐랄까", "um", "uh", "hmm", "er", "ah",
    "ừ", "ờ", "à", "ừm", "ờm", "ơ", "thì", "kiểu",
})
_REPEAT = re.compile(
    r"다시\s*(?:한\s*번)?\s*(?:말씀|질문|읽어|들려|얘기|이야기)|한\s*번\s*더|질문(?:이|을)?\s*(?:뭐|무엇|무슨|다시)|못\s*들었|"
    r"뭐라고(?:\s*(?:요|하셨|하신|말씀)|[?？]|$)|"  # "뭐라고요?" asks to repeat; "뭐라고 해야 할지" is a hesitation
    r"\brepeat\b|say (?:that )?again|once more|one more time|pardon|didn'?t (?:catch|hear)|"
    r"nhắc lại|lặp lại|nói lại|hỏi lại|(?:chưa|không) nghe (?:rõ|kịp|thấy)",
    re.IGNORECASE,
)
_CLARIFY = re.compile(
    r"무슨\s*(?:뜻|의미|말)|어떤\s*(?:의미|뜻)|이해(?:가|를)?\s*(?:잘\s*)?(?:안|못)|좀\s*더\s*쉽게|"
    r"what do you mean|don'?t understand|clarify|"
    r"nghĩa là gì|ý (?:là|bạn là) gì|(?:không|chưa) hiểu|dễ hiểu hơn|rõ hơn được không",
    re.IGNORECASE,
)
_DONT_KNOW = re.compile(
    r"모르겠|모릅니다|몰라요|잘\s*모르|기억(?:이|은)?\s*(?:잘\s*)?(?:안|나지)|생각(?:이)?\s*(?:안|나지)|(?:해본|써본|사용해본)\s*(?:적|경험)?(?:이|은)?\s*없|"
    r"i don'?t know|no idea|not sure|don'?t remember|not familiar|never (?:used|done)|no experience with|"
    r"không biết|không rõ|không nhớ|không chắc|chưa (?:từng|bao giờ)|(?:chưa|không) có kinh nghiệm",
    re.IGNORECASE,
)
_PUNCT = re.compile(r"[\W_]+")
_CLAUSE_END = re.compile(r"[.!?。]+\s*|(?<=[다요죠])\s+")
_REQUEST_MAX_CHARS = 40  # a request to repeat is short; a long answer that happens to say "다시" is an answer
_DONT_KNOW_REST_CHARS = 25  # a "don't know" followed by more than this is a partial answer, not a refusal
_MAX_QUOTE = 120


def _content(text: str) -> str:
    return _PUNCT.sub("", text)


def _words(text: str) -> list[str]:
    return [w for w in (_PUNCT.sub("", t.lower()) for t in text.split()) if w and w not in _FILLERS]


def _hit(cue: str, text: str) -> bool:
    if re.fullmatch(r"[a-z0-9+#.\-]+", cue):  # Latin cue: a whole word, so "java" does not match "javascript"
        return re.search(rf"(?<![a-z0-9]){re.escape(cue)}(?![a-z0-9])", text) is not None
    return cue in text


def _level(point: RubricPoint, text: str) -> PointLevel:
    matched = sum(_hit(c, text) for c in point.keywords)
    if matched >= point.min_hits:
        return "demonstrated"
    return "partial" if matched >= 1 else "not_shown"


def _quote_for(point: RubricPoint, answer: str) -> str | None:
    for clause in _CLAUSE_END.split(answer):
        clause = clause.strip()
        if 4 <= len(clause) <= _MAX_QUOTE and not is_sensitive(clause) and any(_hit(c, clause.lower()) for c in point.keywords):
            return clause
    return None


def analyze(answer: str, item: PlanItem) -> TurnAnalysis:
    """Classify one masked answer and mark each rubric point of `item`. Order: empty, a request, "don't know", too short,
    off topic, then coverage.

    Length is a soft heuristic (MIN_ANSWER_CHARS, MIN_ANSWER_WORDS), never a verdict: a short answer that contains a cue
    of the question's topic ("멱등성이요") is analysed like any other. Only a short answer with no content cue at all is
    "too short"."""
    text = answer.lower()
    words = _words(answer)
    short = len(_content(answer)) <= _REQUEST_MAX_CHARS
    if not words:
        return TurnAnalysis(AnswerType.EMPTY)
    if short and _REPEAT.search(text):
        return TurnAnalysis(AnswerType.REPEAT_REQUEST)
    if short and _CLARIFY.search(text):
        return TurnAnalysis(AnswerType.CLARIFICATION_REQUEST)
    if (m := _DONT_KNOW.search(text)) and len(_content(text[: m.start()] + text[m.end() :])) <= _DONT_KNOW_REST_CHARS:
        return TurnAnalysis(AnswerType.DONT_KNOW)
    topic = [*item.topic_keywords, *(c for p in item.rubric for c in p.keywords)]
    on_topic = any(_hit(c, text) for c in topic)
    if (len(_content(answer)) < MIN_ANSWER_CHARS or len(words) < MIN_ANSWER_WORDS) and not on_topic:
        return TurnAnalysis(AnswerType.TOO_SHORT)
    levels = {p.id: _level(p, text) for p in item.rubric}
    if item.kind != "behavioral" and topic and not on_topic:
        return TurnAnalysis(AnswerType.OFF_TOPIC)
    quotes = []
    for point in item.rubric:
        if levels[point.id] != "not_shown" and (quote := _quote_for(point, answer)) and quote not in quotes:
            quotes.append(quote)
    answer_type = AnswerType.ANSWERED if all(level != "not_shown" for level in levels.values()) else AnswerType.PARTIAL
    return TurnAnalysis(answer_type, levels, verified_quotes(quotes, answer))


def best_levels(*level_maps: dict[str, PointLevel]) -> dict[str, PointLevel]:
    """Per rubric point, the strongest level seen over several answers."""
    out: dict[str, PointLevel] = {}
    for levels in level_maps:
        for pid, level in levels.items():
            if pid not in out or LEVEL_RANK[level] > LEVEL_RANK[out[pid]]:
                out[pid] = level
    return out

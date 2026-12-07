"""Occupation-independent LLM extraction. Quote checks establish provenance, not semantic correctness."""
import json
import unicodedata
from pathlib import Path

from ai.lang import DEFAULT_LANGUAGE, say
from ai.llm.client import LLMClient
from ai.parsing.extract import _CATEGORIES, fix_weights, prompt
from ai.parsing.profile import JdAnalysis, JdRequirement

SCHEMA_VERSION = "jd_requirements.v1"
PROMPT = "jd_universal.md"

# The warnings the company sees next to the analysis, in the job's language (D119)
TEXTS = {
    "duplicate_id": {
        "en": "Duplicate or empty requirement ID: {id}",
        "ko": "중복되었거나 비어 있는 요건 ID: {id}",
        "vi": "Mã yêu cầu bị trùng hoặc để trống: {id}",
    },
    "unverified_source": {
        "en": "Unverified source: {id}",
        "ko": "원문에서 확인되지 않은 근거: {id}",
        "vi": "Không tìm thấy trích dẫn trong văn bản gốc: {id}",
    },
    "empty_fields": {"en": "Empty fields: {id}", "ko": "비어 있는 항목: {id}", "vi": "Trường bị trống: {id}"},
    "invalid_criterion": {
        "en": "Invalid criterion links or name: {name}",
        "ko": "기준의 연결 또는 이름이 올바르지 않음: {name}",
        "vi": "Liên kết hoặc tên tiêu chí không hợp lệ: {name}",
    },
    "unsupported_category": {
        "en": "Unsupported criterion category '{category}': {name}",
        "ko": "지원하지 않는 기준 분류 '{category}': {name}",
        "vi": "Loại tiêu chí không được hỗ trợ '{category}': {name}",
    },
    "unmapped": {
        "en": "Requirements not mapped to criteria: {ids}",
        "ko": "기준에 연결되지 않은 요건: {ids}",
        "vi": "Yêu cầu chưa gắn với tiêu chí nào: {ids}",
    },
    "llm_failed": {
        "en": "Universal LLM analysis failed; rules-based suggestions only.",
        "ko": "AI 분석에 실패하여 규칙 기반 제안만 표시합니다.",
        "vi": "Phân tích bằng AI thất bại; chỉ hiển thị gợi ý theo quy tắc.",
    },
    "no_requirements": {
        "en": "No source-backed requirements found; review the original document.",
        "ko": "원문 근거가 있는 요건을 찾지 못했습니다. 원문을 확인해 주세요.",
        "vi": "Không tìm thấy yêu cầu nào có trích dẫn từ văn bản gốc; hãy xem lại tài liệu gốc.",
    },
}


class UniversalOutput(JdAnalysis):
    requirements: list[JdRequirement]


def _normalize(text: str) -> str:
    return " ".join(unicodedata.normalize("NFC", text).split())


def _finalize_universal_jd(text: str, min_years: int | None, result: UniversalOutput, language: str = DEFAULT_LANGUAGE) -> JdAnalysis:
    source = _normalize(text)
    warnings = []
    requirements = []
    counts: dict[str, int] = {}
    for r in result.requirements:
        counts[r.requirement_id] = counts.get(r.requirement_id, 0) + 1
    for r in result.requirements:
        quote = _normalize(r.source)
        if counts[r.requirement_id] != 1 or not r.requirement_id.strip():
            warnings.append(say(TEXTS["duplicate_id"], language, id=r.requirement_id))
        elif not quote or quote not in source:
            warnings.append(say(TEXTS["unverified_source"], language, id=r.requirement_id))
        elif not all(v.strip() for v in (r.text, r.role, r.category)):
            warnings.append(say(TEXTS["empty_fields"], language, id=r.requirement_id))
        else:
            requirements.append(r)
    ids = {r.requirement_id for r in requirements}
    criteria = []
    names = set()
    for c in result.criteria:
        name = _normalize(c.name).casefold()
        links = c.requirement_ids
        if not name or name in names or not links or not set(links) <= ids or len(links) != len(set(links)):
            warnings.append(say(TEXTS["invalid_criterion"], language, name=c.name))
            continue
        if c.category not in _CATEGORIES:
            warnings.append(say(TEXTS["unsupported_category"], language, category=c.category, name=c.name))
            continue
        names.add(name)
        criteria.append(c)
    criteria = fix_weights(criteria)
    covered = {rid for c in criteria for rid in c.requirement_ids}
    if ids - covered:
        warnings.append(say(TEXTS["unmapped"], language, ids=", ".join(sorted(ids - covered))))
    if not requirements:
        warnings.append(say(TEXTS["no_requirements"], language))
    if min_years is not None:
        result.profile.min_years = min_years
    return JdAnalysis(profile=result.profile, criteria=criteria, requirements=requirements,
                      requirement_schema=SCHEMA_VERSION, warnings=warnings)


def analyze_universal_jd(title: str, text: str, min_years: int | None, llm: LLMClient, language: str = DEFAULT_LANGUAGE) -> JdAnalysis:
    result = llm.complete_json(
        prompt(PROMPT, language),
        json.dumps({"target_title": title, "document": text}, ensure_ascii=False),
        UniversalOutput, max_tokens=16000,
    )
    return _finalize_universal_jd(text, min_years, result, language)



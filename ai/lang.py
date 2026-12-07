"""The product languages (docs/DECISIONS.md D119): every AI-written text is made in one of them.

Rules-mode text lives next to the code that writes it, as `TEXTS`: message key -> {language: template}, every language
present (ai/tests/test_lang.py checks every module that has one). `say` picks a template and fills it.
"""
from collections.abc import Mapping
from typing import Literal, get_args

Language = Literal["en", "ko", "vi"]
LANGUAGES: tuple[str, ...] = get_args(Language)
DEFAULT_LANGUAGE: Language = "en"
# The name a prompt uses for the language it asks for (the `{LANGUAGE}` of ai/prompts)
LANGUAGE_NAMES: dict[str, str] = {"en": "English", "ko": "Korean", "vi": "Vietnamese"}


def language_check(column: str) -> str:
    """The SQL check that keeps a language column to the product languages."""
    return f"{column} IN ({', '.join(repr(code) for code in LANGUAGES)})"


def say(message: Mapping[str, str], language: str, /, **values: object) -> str:
    """The template of `message` in `language` (English for an unknown code), filled with `values`."""
    template = message.get(language) or message[DEFAULT_LANGUAGE]
    return template.format(**values) if values else template


_DURATION = {
    "years": {"en": "{n} years", "ko": "{n}년", "vi": "{n} năm"},
    "year": {"en": "1 year", "ko": "1년", "vi": "1 năm"},
    "months": {"en": "{n} months", "ko": "{n}개월", "vi": "{n} tháng"},
    "month": {"en": "1 month", "ko": "1개월", "vi": "1 tháng"},
}


def duration(months: int, language: str = DEFAULT_LANGUAGE) -> str:
    """A span of months as years and months in `language`: "2 years 3 months", "2년 3개월", "2 năm 3 tháng"."""
    years, rest = divmod(months, 12)

    def part(n: int, unit: str) -> str:
        return say(_DURATION[unit], language) if n == 1 else say(_DURATION[f"{unit}s"], language, n=n)

    if not years:
        return part(rest, "month")
    return f"{part(years, 'year')} {part(rest, 'month')}" if rest else part(years, "year")

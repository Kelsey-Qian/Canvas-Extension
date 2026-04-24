"""
PHI de-identification helpers built around opaque placeholders.

The active anonymizer is scoped to the current request/session so mappings are
reversible within one LLM interaction, but do not leak across unrelated syncs
or chats. We intentionally use placeholders such as ``[[PERSON_1]]`` instead of
fake natural-language names so draft-generation models cannot accidentally copy
hallucinated aliases such as "Noah" into user-facing content.
"""

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
import re

from presidio_analyzer import AnalyzerEngine, RecognizerResult

from app.core.config import settings


ANALYZED_FIELDS = (
    "PERSON",
    "EMAIL_ADDRESS",
    "PHONE_NUMBER",
    "US_SSN",
    "CREDIT_CARD",
    "DATE_TIME",
    "LOCATION",
    "MEDICAL_LICENSE",
)

PLACEHOLDER_LABELS = {
    "PERSON": "PERSON",
    "EMAIL_ADDRESS": "EMAIL",
    "PHONE_NUMBER": "PHONE",
    "US_SSN": "SSN",
    "CREDIT_CARD": "CARD",
    "DATE_TIME": "DATE_TIME",
    "LOCATION": "LOCATION",
    "MEDICAL_LICENSE": "MEDICAL_LICENSE",
}

_placeholder_pattern = re.compile(r"\[\[[A-Z_]+_\d+\]\]")
_analyzer_engine: AnalyzerEngine | None = None


def _get_analyzer_engine() -> AnalyzerEngine:
    global _analyzer_engine
    if _analyzer_engine is None:
        _analyzer_engine = AnalyzerEngine()
    return _analyzer_engine


@dataclass
class PlaceholderReversibleAnonymizer:
    analyzer: AnalyzerEngine
    counters: dict[str, int] = field(default_factory=dict)
    original_to_placeholder: dict[tuple[str, str], str] = field(default_factory=dict)
    placeholder_to_original: dict[str, str] = field(default_factory=dict)

    def anonymize(self, text: str) -> str:
        if not text:
            return text

        analyzer_results = self._resolve_results(text)
        if not analyzer_results:
            return text

        anonymized_chunks: list[str] = []
        cursor = 0
        for result in analyzer_results:
            anonymized_chunks.append(text[cursor : result.start])
            original_value = text[result.start : result.end]
            anonymized_chunks.append(
                self._get_placeholder(result.entity_type, original_value)
            )
            cursor = result.end

        anonymized_chunks.append(text[cursor:])
        return "".join(anonymized_chunks)

    def deanonymize(self, text: str) -> str:
        if not text:
            return text

        return _placeholder_pattern.sub(
            lambda match: self.placeholder_to_original.get(
                match.group(0),
                match.group(0),
            ),
            text,
        )

    def _resolve_results(self, text: str) -> list[RecognizerResult]:
        raw_results = self.analyzer.analyze(
            text=text,
            language="en",
            entities=list(ANALYZED_FIELDS),
        )
        sorted_results = sorted(
            raw_results,
            key=lambda result: (
                result.start,
                -(result.end - result.start),
                -(result.score or 0),
            ),
        )

        accepted_results: list[RecognizerResult] = []
        for result in sorted_results:
            if accepted_results and result.start < accepted_results[-1].end:
                continue
            accepted_results.append(result)

        return accepted_results

    def _get_placeholder(self, entity_type: str, original_value: str) -> str:
        normalized_original = original_value.strip()
        placeholder_key = (entity_type, normalized_original)
        existing_placeholder = self.original_to_placeholder.get(placeholder_key)
        if existing_placeholder is not None:
            return existing_placeholder

        placeholder_label = PLACEHOLDER_LABELS.get(entity_type, entity_type.upper())
        next_index = self.counters.get(placeholder_label, 0) + 1
        self.counters[placeholder_label] = next_index
        placeholder = f"[[{placeholder_label}_{next_index}]]"

        self.original_to_placeholder[placeholder_key] = placeholder
        self.placeholder_to_original[placeholder] = normalized_original
        return placeholder


_current_anonymizer: ContextVar[PlaceholderReversibleAnonymizer | None] = ContextVar(
    "phi_anonymizer",
    default=None,
)


def _build_anonymizer() -> PlaceholderReversibleAnonymizer:
    return PlaceholderReversibleAnonymizer(analyzer=_get_analyzer_engine())


@contextmanager
def phi_session():
    """
    Create an isolated reversible anonymization scope for one LLM interaction.
    """
    anonymizer = _build_anonymizer()
    token = _current_anonymizer.set(anonymizer)
    try:
        yield anonymizer
    finally:
        _current_anonymizer.reset(token)


def get_anonymizer() -> PlaceholderReversibleAnonymizer:
    """
    Return the currently active anonymizer.

    LLM-facing code should run inside ``phi_session()`` so the mapping is shared
    for that request and discarded afterwards.
    """
    anonymizer = _current_anonymizer.get()
    if anonymizer is None:
        anonymizer = _build_anonymizer()
        _current_anonymizer.set(anonymizer)
    return anonymizer


def anonymize_phi(text: str) -> str:
    """Anonymize PHI in text."""
    return get_anonymizer().anonymize(text)


def deanonymize_phi(text: str) -> str:
    """Restore original PHI in text."""
    return get_anonymizer().deanonymize(text)


def anonymize_for_llm(text: str | None) -> str | None:
    """Mask PHI before sending text to an LLM-facing surface."""
    if text is None or not settings.phi_anonymization_enabled:
        return text
    return anonymize_phi(text)


def deanonymize_from_llm(text: str | None) -> str | None:
    """Restore masked PHI after an LLM produced a response."""
    if text is None or not settings.phi_anonymization_enabled:
        return text
    return deanonymize_phi(text)

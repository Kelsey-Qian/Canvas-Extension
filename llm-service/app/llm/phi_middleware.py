"""
PHI de-identification helpers built around PresidioReversibleAnonymizer.

The active anonymizer is scoped to the current request/session so mappings are
reversible within one LLM interaction, but do not leak across unrelated syncs
or chats.
"""

from contextlib import contextmanager
from contextvars import ContextVar

from langchain_experimental.data_anonymizer import PresidioReversibleAnonymizer

from app.core.config import settings


_current_anonymizer: ContextVar[PresidioReversibleAnonymizer | None] = ContextVar(
    "phi_anonymizer",
    default=None,
)


def _build_anonymizer() -> PresidioReversibleAnonymizer:
    return PresidioReversibleAnonymizer(
        analyzed_fields=[
            "PERSON",
            "EMAIL_ADDRESS",
            "PHONE_NUMBER",
            "US_SSN",
            "CREDIT_CARD",
            "DATE_TIME",
            "LOCATION",
            "MEDICAL_LICENSE",
        ],
        faker_seed=42,
    )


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


def get_anonymizer() -> PresidioReversibleAnonymizer:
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

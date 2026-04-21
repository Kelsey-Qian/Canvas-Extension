"""
PHI De-identification using LangChain's built-in PresidioReversibleAnonymizer.
Simple wrapper for easy integration.
"""

from langchain_experimental.data_anonymizer import PresidioReversibleAnonymizer


# Global anonymizer instance (maintains mapping across requests in same session)
_anonymizer = PresidioReversibleAnonymizer(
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
    faker_seed=42
)


def anonymize_phi(text: str) -> str:
    """Anonymize PHI in text."""
    return _anonymizer.anonymize(text)


def deanonymize_phi(text: str) -> str:
    """Restore original PHI in text."""
    return _anonymizer.deanonymize(text)


def get_anonymizer():
    """Get the global anonymizer instance."""
    return _anonymizer

import os
import sys


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


from app.llm.phi_middleware import anonymize_for_llm, deanonymize_from_llm, phi_session


def test_phi_anonymization_uses_opaque_placeholders():
    with phi_session():
        anonymized = anonymize_for_llm(
            "Scott Swanson can be reached at scott.swanson@wisc.edu."
        )

    assert anonymized == "[[PERSON_1]] can be reached at [[EMAIL_1]]."


def test_phi_deanonymization_restores_placeholders_exactly():
    with phi_session():
        anonymized = anonymize_for_llm(
            "Scott Swanson can be reached at scott.swanson@wisc.edu."
        )
        restored = deanonymize_from_llm(anonymized)

    assert restored == "Scott Swanson can be reached at scott.swanson@wisc.edu."


def test_phi_anonymization_reuses_same_placeholder_within_request_scope():
    with phi_session():
        anonymized = anonymize_for_llm(
            "Scott Swanson asked Scott Swanson to email scott.swanson@wisc.edu."
        )

    assert anonymized == (
        "[[PERSON_1]] asked [[PERSON_1]] to email [[EMAIL_1]]."
    )

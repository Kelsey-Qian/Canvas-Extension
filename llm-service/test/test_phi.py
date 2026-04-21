"""
Simple test script for PHI de-identification.
Run this before starting the full service to verify Presidio is working.
"""

import sys
import os

# Add current directory and app to path
current_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, current_dir)
sys.path.insert(0, os.path.join(current_dir, 'app'))

def test_phi_anonymization():
    """Test PHI anonymization with sample data."""

    print("=" * 80)
    print("PHI De-identification Test")
    print("=" * 80)

    try:
        from app.llm.phi_middleware import anonymize_phi, deanonymize_phi
        print("[OK] Successfully imported PHI middleware\n")
    except ImportError as e:
        print(f"[FAIL] Failed to import: {e}")
        print("\nPlease install dependencies first:")
        print("  pip install -r requirements.txt")
        print("  python -m spacy download en_core_web_lg")
        return False

    # Test cases
    test_cases = [
        {
            "name": "Name and SSN",
            "input": "Patient John Doe with SSN 123-45-6789 visited today.",
        },
        {
            "name": "Email and Phone",
            "input": "Contact: john.doe@email.com or call 555-123-4567",
        },
        {
            "name": "Date and Location",
            "input": "Admitted on 2024-01-15 at Boston General Hospital",
        },
        {
            "name": "Credit Card",
            "input": "Payment via card 4532-1234-5678-9010",
        },
        {
            "name": "Multiple PHI",
            "input": "Sarah Johnson (sarah@email.com, 555-999-8888) born 1985-03-20 lives at 123 Main St",
        },
    ]

    all_passed = True

    for i, test in enumerate(test_cases, 1):
        print(f"\n{'─' * 80}")
        print(f"Test {i}: {test['name']}")
        print(f"{'─' * 80}")

        original = test['input']
        print(f"\n📝 Original:\n   {original}")

        try:
            # Anonymize
            anonymized = anonymize_phi(original)
            print(f"\n🔒 Anonymized:\n   {anonymized}")

            # Check if actually anonymized
            if anonymized == original:
                print("   ⚠️  WARNING: No anonymization occurred!")

            # De-anonymize
            restored = deanonymize_phi(anonymized)
            print(f"\n🔓 Restored:\n   {restored}")

            # Verify restoration
            if restored == original:
                print("   [OK] Perfect restoration!")
            else:
                print(f"   ⚠️  Restoration differs from original")
                print(f"   Expected: {original}")
                print(f"   Got:      {restored}")
                all_passed = False

        except Exception as e:
            print(f"\n   [FAIL] ERROR: {e}")
            all_passed = False

    print(f"\n{'=' * 80}")
    if all_passed:
        print("[OK] All tests completed successfully!")
    else:
        print("⚠️  Some tests had issues - check output above")
    print("=" * 80)

    return all_passed


def test_mapping_persistence():
    """Test that mapping persists across multiple calls."""
    from app.llm.phi_middleware import anonymize_phi, deanonymize_phi, get_anonymizer

    print("\n" + "=" * 80)
    print("Mapping Persistence Test")
    print("=" * 80)

    # First message
    msg1 = "John Doe has diabetes"
    anon1 = anonymize_phi(msg1)
    print(f"\nMessage 1 (original): {msg1}")
    print(f"Message 1 (anonymized): {anon1}")

    # Second message with same name
    msg2 = "John Doe needs insulin"
    anon2 = anonymize_phi(msg2)
    print(f"\nMessage 2 (original): {msg2}")
    print(f"Message 2 (anonymized): {anon2}")

    # Check if same person gets same token
    if "<PERSON>" in anon1 and anon1.split("<PERSON>")[0] == anon2.split("<PERSON>")[0]:
        print("\n[OK] Same person consistently anonymized")
    else:
        print("\n⚠️  Inconsistent anonymization across messages")

    # Restore both
    restored1 = deanonymize_phi(anon1)
    restored2 = deanonymize_phi(anon2)

    print(f"\nRestored 1: {restored1}")
    print(f"Restored 2: {restored2}")

    if restored1 == msg1 and restored2 == msg2:
        print("[OK] Both messages correctly restored")
    else:
        print("[FAIL] Restoration failed")

    # Show mapping
    mapping = get_anonymizer().deanonymizer_mapping
    print(f"\n📋 Current mapping ({len(mapping)} entries):")
    for key, value in mapping.items():
        print(f"   {key} → {value}")


if __name__ == "__main__":
    print("\n=== Starting PHI De-identification Tests ===\n")

    success = test_phi_anonymization()

    if success:
        test_mapping_persistence()

    print("\n=== Test complete! ===\n")

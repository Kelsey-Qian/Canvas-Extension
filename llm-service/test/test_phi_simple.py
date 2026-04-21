"""
Simple PHI de-identification test using Presidio directly.
"""

from langchain_experimental.data_anonymizer import PresidioReversibleAnonymizer

print("=" * 80)
print("PHI De-identification Test")
print("=" * 80)

# Initialize anonymizer
print("\nInitializing Presidio anonymizer...")
anonymizer = PresidioReversibleAnonymizer(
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
print("[OK] Anonymizer initialized")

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
        "name": "Multiple PHI",
        "input": "Sarah Johnson (sarah@email.com, 555-999-8888) born 1985-03-20",
    },
]

print("\n" + "=" * 80)
print("Running Tests")
print("=" * 80)

for i, test in enumerate(test_cases, 1):
    print(f"\n--- Test {i}: {test['name']} ---")

    original = test['input']
    print(f"\nOriginal:\n  {original}")

    # Anonymize
    anonymized = anonymizer.anonymize(original)
    print(f"\nAnonymized:\n  {anonymized}")

    # De-anonymize
    restored = anonymizer.deanonymize(anonymized)
    print(f"\nRestored:\n  {restored}")

    # Check
    if restored == original:
        print("  [OK] Perfect restoration!")
    else:
        print(f"  [WARN] Differs from original")

# Show mapping
print("\n" + "=" * 80)
print("Anonymization Mapping")
print("=" * 80)
mapping = anonymizer.deanonymizer_mapping
print(f"\nTotal entries: {len(mapping)}")
for key, value in list(mapping.items())[:10]:  # Show first 10
    print(f"  {key} -> {value}")

print("\n" + "=" * 80)
print("[OK] Test complete!")
print("=" * 80)

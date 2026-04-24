from langchain_openai import ChatOpenAI

from app.core.config import settings
from app.llm.phi_middleware import (
    anonymize_for_llm,
    deanonymize_from_llm,
    phi_session,
)
from app.prompts.contact_extraction_prompt import CONTACT_EXTRACTION_SYSTEM_PROMPT
from app.schemas.contact_extraction import (
    ContactPerson,
    CourseContactExtractionRequest,
    CourseContactExtractionResponse,
)


class CourseContactExtractionService:
    def __init__(self):
        self.model = ChatOpenAI(
            model=settings.model_name,
            temperature=0,
        ).with_structured_output(CourseContactExtractionResponse)

    def extract(
        self,
        request: CourseContactExtractionRequest,
    ) -> CourseContactExtractionResponse:
        if not request.documents:
            return CourseContactExtractionResponse()

        with phi_session():
            document_sections: list[str] = []
            for index, document in enumerate(request.documents, start=1):
                masked_content = anonymize_for_llm(document.contentText) or ""
                section_lines = [
                    f"Document {index}:",
                    f"Source type: {document.sourceType or 'unknown'}",
                    f"Title: {anonymize_for_llm(document.title) or 'untitled'}",
                    "Content:",
                    masked_content,
                ]
                document_sections.append("\n".join(section_lines))

            course_label = anonymize_for_llm(request.courseName) or "Unknown course"
            joined_documents = "\n\n".join(document_sections)
            try:
                safe_course_id = str(int(request.canvasCourseId)) if request.canvasCourseId is not None else "unknown"
            except (TypeError, ValueError):
                safe_course_id = "unknown"
            user_prompt = (
                f"Canvas course ID: {safe_course_id}\n"
                f"Course name: {course_label}\n\n"
                "Extract the primary teaching-team contacts and communication "
                "policy from these documents.\n\n"
                f"{joined_documents}"
            )

            raw_response = self.model.invoke(
                [
                    ("system", CONTACT_EXTRACTION_SYSTEM_PROMPT),
                    ("user", user_prompt),
                ]
            )

            preferred_contact_method = self._normalize_contact_method(
                raw_response.preferredContactMethod
            )
            preferred_contact_notes = self._normalize(
                deanonymize_from_llm(raw_response.preferredContactNotes)
            )
            if preferred_contact_method is None:
                preferred_contact_notes = None

            return CourseContactExtractionResponse(
                instructors=self._normalize_contacts(raw_response.instructors),
                tas=self._normalize_contacts(raw_response.tas),
                preferredContactMethod=preferred_contact_method,
                preferredContactNotes=preferred_contact_notes,
            )

    def _normalize(self, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None

    def _normalize_contact_method(self, value: str | None) -> str | None:
        normalized = self._normalize(value)
        if normalized is None:
            return None

        lower_value = normalized.lower()
        allowed_values = {"piazza", "ed_discussion", "email", "office_hours"}
        return lower_value if lower_value in allowed_values else None

    def _normalize_contacts(
        self,
        contacts: list[ContactPerson] | None,
    ) -> list[ContactPerson]:
        if not contacts:
            return []

        normalized_contacts: list[ContactPerson] = []
        seen: set[tuple[str | None, str | None]] = set()

        for contact in contacts:
            if contact is None:
                continue

            name = self._normalize(deanonymize_from_llm(contact.name))
            email = self._normalize(deanonymize_from_llm(contact.email))
            if name is None and email is None:
                continue

            dedupe_key = (
                name.casefold() if name else None,
                email.casefold() if email else None,
            )
            if dedupe_key in seen:
                continue

            seen.add(dedupe_key)
            normalized_contacts.append(ContactPerson(name=name, email=email))

        return normalized_contacts

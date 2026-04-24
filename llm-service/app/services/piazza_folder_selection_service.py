from langchain_openai import ChatOpenAI

from app.core.config import settings
from app.llm.phi_middleware import (
    anonymize_for_llm,
    deanonymize_from_llm,
    phi_session,
)
from app.prompts.piazza_folder_selection_prompt import (
    PIAZZA_FOLDER_SELECTION_SYSTEM_PROMPT,
)
from app.schemas.piazza_folder_selection import (
    PiazzaFolderSelectionRequest,
    PiazzaFolderSelectionResponse,
)


class PiazzaFolderSelectionService:
    def __init__(self):
        self.model = ChatOpenAI(
            model=settings.model_name,
            temperature=0,
        ).with_structured_output(PiazzaFolderSelectionResponse)

    def select_folder(
        self,
        request: PiazzaFolderSelectionRequest,
    ) -> PiazzaFolderSelectionResponse:
        normalized_title = self._normalize(request.draftTitle)
        normalized_body = self._normalize(request.draftBody)
        normalized_course_name = self._normalize(request.courseName)

        folder_options = self._normalize_folder_options(request.folderOptions)
        if not folder_options:
            return PiazzaFolderSelectionResponse()

        if normalized_title is None and normalized_body is None:
            return PiazzaFolderSelectionResponse()

        with phi_session():
            option_lines: list[str] = []
            for index, option in enumerate(folder_options, start=1):
                option_lines.append(f"{index}. {anonymize_for_llm(option) or option}")

            user_prompt = (
                f"Course name: {anonymize_for_llm(normalized_course_name) or 'Unknown course'}\n"
                f"Draft title: {anonymize_for_llm(normalized_title) or '(empty)'}\n"
                f"Draft body:\n{anonymize_for_llm(normalized_body) or '(empty)'}\n\n"
                "Ordered folder options:\n"
                f"{chr(10).join(option_lines)}\n\n"
                "Return the best folder index for this draft."
            )

            raw_response = self.model.invoke(
                [
                    ("system", PIAZZA_FOLDER_SELECTION_SYSTEM_PROMPT),
                    ("user", user_prompt),
                ]
            )

            selected_index = raw_response.selectedIndex
            if (
                selected_index is not None
                and (selected_index < 1 or selected_index > len(folder_options))
            ):
                selected_index = None

            return PiazzaFolderSelectionResponse(
                selectedIndex=selected_index,
                reason=self._normalize(deanonymize_from_llm(raw_response.reason)),
                usedFallback=bool(raw_response.usedFallback),
            )

    def _normalize(self, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None

    def _normalize_folder_options(self, values: list[str] | None) -> list[str]:
        if not values:
            return []

        normalized_values: list[str] = []
        seen: set[str] = set()
        for value in values:
            normalized_value = self._normalize(value)
            if normalized_value is None:
                continue

            dedupe_key = normalized_value.casefold()
            if dedupe_key in seen:
                continue

            seen.add(dedupe_key)
            normalized_values.append(normalized_value)

        return normalized_values

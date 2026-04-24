from typing import Optional

from langchain_core.tools import tool

from app.services.draft_workflow_service import DraftWorkflowService

_draft_workflow_service: DraftWorkflowService | None = None


def _get_draft_workflow_service() -> DraftWorkflowService:
    global _draft_workflow_service
    if _draft_workflow_service is None:
        _draft_workflow_service = DraftWorkflowService()
    return _draft_workflow_service


@tool(return_direct=True, response_format="content_and_artifact")
def draft_course_email(
    user_request: str,
    recipient_hint: Optional[str] = None,
    course_hint: Optional[str] = None,
    canvas_course_id: Optional[int] = None,
) -> tuple[str, dict | None]:
    """
    Generate a structured email draft for a course contact.

    Use this only after you know the user wants an email draft or a reply email.
    If the course or recipient is still ambiguous, the tool returns a short
    clarification question instead of a draft.

    Args:
        user_request: The user's latest request or reply in the email workflow
        recipient_hint: Optional recipient name if the conversation already chose one
        course_hint: Optional course name/code hint if the user mentioned it
        canvas_course_id: Optional Canvas course ID when the target course is known
    """
    result = _get_draft_workflow_service().build_email_draft(
        user_request=user_request,
        recipient_hint=recipient_hint,
        course_hint=course_hint,
        canvas_course_id=canvas_course_id,
    )
    return result.content, result.assistant_payload


@tool(return_direct=True, response_format="content_and_artifact")
def draft_piazza_post(
    user_request: str,
    course_hint: Optional[str] = None,
    canvas_course_id: Optional[int] = None,
) -> tuple[str, dict | None]:
    """
    Generate a structured Piazza or discussion-board draft.

    Use this only after you know the user wants a Piazza or discussion-board
    draft. If the course is still ambiguous, the tool returns a short
    clarification question instead of a draft.

    Args:
        user_request: The user's latest request or reply in the Piazza workflow
        course_hint: Optional course name/code hint if the user mentioned it
        canvas_course_id: Optional Canvas course ID when the target course is known
    """
    result = _get_draft_workflow_service().build_piazza_draft(
        user_request=user_request,
        course_hint=course_hint,
        canvas_course_id=canvas_course_id,
    )
    return result.content, result.assistant_payload

from typing import Literal

from pydantic import BaseModel, Field


class DraftWorkflowPlan(BaseModel):
    effective_user_request: str = Field(
        description=(
            "The full draft request to fulfill. If the latest user message is answering "
            "a prior clarification, merge the earlier draft intent into this field."
        )
    )
    resolved_canvas_course_id: int | None = Field(
        default=None,
        description=(
            "Canvas course ID selected from the provided course options. Leave null when "
            "the course is still ambiguous or missing."
        ),
    )
    needs_course_clarification: bool = Field(
        default=False,
        description="Whether the assistant must ask the user to choose or confirm a course.",
    )
    course_clarification_message: str | None = Field(
        default=None,
        description=(
            "One short user-facing question asking which course to use when the course is "
            "still ambiguous or missing."
        ),
    )
    should_include_page_context: bool = Field(
        default=False,
        description=(
            "Whether the visible Canvas page content should be passed into the final draft "
            "generation step."
        ),
    )


class EmailDraftDecision(BaseModel):
    status: Literal["draft", "clarify_recipient"] = Field(
        description="Whether to return a final draft or ask the user which contact to email."
    )
    clarification_message: str | None = Field(
        default=None,
        description="One short user-facing recipient clarification question when needed.",
    )
    selected_contact_id: str | None = Field(
        default=None,
        description="The chosen contact_id from the provided stored contacts when drafting.",
    )
    subject: str | None = Field(
        default=None,
        description="Short email subject line when status is draft.",
    )
    body: str | None = Field(
        default=None,
        description="Full email body when status is draft.",
    )


class PiazzaDraftResult(BaseModel):
    title: str = Field(description="Short Piazza post title.")
    body: str = Field(description="Full Piazza post body text.")

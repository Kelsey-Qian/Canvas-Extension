import json
import re
from typing import Any


EMAIL_DRAFT_PATTERN = re.compile(
    r"EMAIL_DRAFT\s*Subject:\s*(.+?)\s*Body:\s*([\s\S]*?)\s*END_EMAIL_DRAFT",
    re.IGNORECASE,
)
EMAIL_RECIPIENT_PATTERN = re.compile(
    r"EMAIL_RECIPIENT\s*Name:\s*(.*?)\s*Email:\s*(.*?)\s*Role:\s*(.*?)\s*END_EMAIL_RECIPIENT",
    re.IGNORECASE,
)
PIAZZA_DRAFT_PATTERN = re.compile(
    r"PIAZZA_DRAFT\s*Title:\s*(.+?)\s*Body:\s*([\s\S]*?)\s*END_PIAZZA_DRAFT",
    re.IGNORECASE,
)
PIAZZA_COURSE_PATTERN = re.compile(
    r"PIAZZA_COURSE\s*CanvasCourseId:\s*(\d+)\s*CourseName:\s*(.*?)\s*PiazzaCanvasUrl:\s*(.*?)\s*END_PIAZZA_COURSE",
    re.IGNORECASE,
)


def normalize_assistant_payload(raw_payload: Any) -> dict[str, Any] | None:
    if not isinstance(raw_payload, dict):
        return None

    payload_type = _normalize_string(raw_payload.get("type"))
    body = _normalize_string(raw_payload.get("body"))
    if payload_type not in {"email_draft", "piazza_draft"} or body is None:
        return None

    recipient = None
    raw_recipient = raw_payload.get("recipient")
    if isinstance(raw_recipient, dict):
        email = _normalize_string(raw_recipient.get("email"))
        if email is not None:
            recipient = {
                "name": _normalize_string(raw_recipient.get("name")),
                "email": email,
                "role": _normalize_string(raw_recipient.get("role")),
            }

    course = None
    raw_course = raw_payload.get("course")
    if isinstance(raw_course, dict):
        canvas_course_id = _normalize_int(raw_course.get("canvasCourseId"))
        course_name = _normalize_string(raw_course.get("courseName"))
        piazza_canvas_url = _normalize_string(raw_course.get("piazzaCanvasUrl"))
        if (
            canvas_course_id is not None
            or course_name is not None
            or piazza_canvas_url is not None
        ):
            course = {
                "canvasCourseId": canvas_course_id,
                "courseName": course_name,
                "piazzaCanvasUrl": piazza_canvas_url,
            }

    if payload_type == "email_draft":
        subject = _normalize_string(raw_payload.get("subject"))
        if subject is None:
            return None
        return {
            "type": payload_type,
            "subject": subject,
            "title": None,
            "body": body,
            "recipient": recipient,
            "course": None,
        }

    title = _normalize_string(raw_payload.get("title"))
    if title is None:
        return None
    return {
        "type": payload_type,
        "subject": None,
        "title": title,
        "body": body,
        "recipient": None,
        "course": course,
    }


def parse_assistant_payload(content: str | None) -> dict[str, Any] | None:
    raw_content = (content or "").strip()
    if not raw_content:
        return None

    json_payload = _parse_json_assistant_payload(raw_content)
    if json_payload is not None:
        return json_payload

    email_match = EMAIL_DRAFT_PATTERN.search(raw_content)
    if email_match:
        subject = email_match.group(1).strip()
        body = email_match.group(2).strip()
        if not subject or not body:
            return None

        recipient_match = EMAIL_RECIPIENT_PATTERN.search(raw_content)
        recipient = None
        if recipient_match:
            email = recipient_match.group(2).strip()
            if email:
                recipient = {
                    "name": recipient_match.group(1).strip() or None,
                    "email": email,
                    "role": recipient_match.group(3).strip() or None,
                }

        return {
            "type": "email_draft",
            "subject": subject,
            "title": None,
            "body": body,
            "recipient": recipient,
            "course": None,
        }

    piazza_match = PIAZZA_DRAFT_PATTERN.search(raw_content)
    if piazza_match:
        title = piazza_match.group(1).strip()
        body = piazza_match.group(2).strip()
        if not title or not body:
            return None

        course_match = PIAZZA_COURSE_PATTERN.search(raw_content)
        course = None
        if course_match:
            canvas_course_id = course_match.group(1).strip()
            try:
                parsed_course_id = int(canvas_course_id)
            except ValueError:
                parsed_course_id = None

            if parsed_course_id is not None:
                course = {
                    "canvasCourseId": parsed_course_id,
                    "courseName": course_match.group(2).strip(),
                    "piazzaCanvasUrl": course_match.group(3).strip() or None,
                }

        return {
            "type": "piazza_draft",
            "subject": None,
            "title": title,
            "body": body,
            "recipient": None,
            "course": course,
        }

    return None


def build_display_content(
    content: str | None,
    assistant_payload: dict[str, Any] | None,
) -> str:
    raw_content = (content or "").strip()
    if not assistant_payload:
        return raw_content or "No response generated."

    payload_type = assistant_payload.get("type")
    if payload_type == "email_draft":
        recipient = assistant_payload.get("recipient") or {}
        recipient_name = (recipient.get("name") or "").strip()
        recipient_email = (recipient.get("email") or "").strip()
        target = recipient_name or recipient_email
        if target:
            return (
                f"I've prepared an email draft for {target}. "
                "Review it below before opening your mail composer."
            )
        return "I've prepared an email draft. Review it below before opening your mail composer."

    if payload_type == "piazza_draft":
        course = assistant_payload.get("course") or {}
        course_name = (course.get("courseName") or "").strip()
        if course_name:
            return (
                f"I've prepared a Piazza draft for {course_name}. "
                "Review it below before opening Piazza."
            )
        return "I've prepared a Piazza draft. Review it below before opening Piazza."

    return raw_content or "No response generated."


def build_stored_assistant_message(
    content: str | None,
    assistant_payload: dict[str, Any] | None,
) -> str:
    display_content = build_display_content(content, assistant_payload)
    normalized_payload = normalize_assistant_payload(assistant_payload)
    if normalized_payload is None:
        return display_content

    return json.dumps(
        {
            "display": display_content,
            "assistantPayload": normalized_payload,
        },
        ensure_ascii=False,
    )


def parse_stored_assistant_message(
    content: str | None,
) -> tuple[str, dict[str, Any] | None]:
    raw_content = (content or "").strip()
    if not raw_content:
        return "No response generated.", None

    try:
        parsed = json.loads(raw_content)
    except json.JSONDecodeError:
        parsed = None

    if isinstance(parsed, dict):
        assistant_payload = normalize_assistant_payload(parsed.get("assistantPayload"))
        display_content = _normalize_string(parsed.get("display"))
        if assistant_payload is not None:
            return (
                display_content or build_display_content(None, assistant_payload),
                assistant_payload,
            )
        if display_content is not None:
            return display_content, None

    assistant_payload = parse_assistant_payload(raw_content)
    return build_display_content(raw_content, assistant_payload), assistant_payload


def _parse_json_assistant_payload(content: str) -> dict[str, Any] | None:
    try:
        parsed = json.loads(content)
    except json.JSONDecodeError:
        return None

    if isinstance(parsed, dict):
        return normalize_assistant_payload(parsed.get("assistantPayload")) or normalize_assistant_payload(
            parsed
        )

    return None


def _normalize_string(value: Any) -> str | None:
    if value is None:
        return None
    normalized = str(value).strip()
    return normalized or None


def _normalize_int(value: Any) -> int | None:
    if value is None:
        return None

    try:
        return int(value)
    except (TypeError, ValueError):
        return None

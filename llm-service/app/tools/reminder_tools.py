from typing import Optional

from langchain_core.tools import tool

from app.tools.backend_client import request_json, sanitize_tool_output


def _describe_offset(offset_minutes: int) -> str:
    if offset_minutes == -1:
        return "Immediately"
    if offset_minutes == 0:
        return "At the due time"
    if offset_minutes % 60 == 0:
        hours = offset_minutes // 60
        label = "hour" if hours == 1 else "hours"
        return f"{hours} {label} before the due date"
    return f"{offset_minutes} minutes before the due date"


def _format_reminder_rule(rule: dict) -> str:
    return (
        f"- Rule ID: {rule.get('id')}\n"
        f"  Channel: {rule.get('channel')}\n"
        f"  Enabled: {'yes' if rule.get('enabled') else 'no'}\n"
        f"  Offset Minutes: {rule.get('offsetMinutes')}\n"
        f"  Timing: {_describe_offset(rule.get('offsetMinutes', 0))}"
    )


def _format_reminder(reminder: dict) -> str:
    return (
        f"- Delivery ID: {reminder.get('deliveryId')}\n"
        f"  Todo ID: {reminder.get('todoId')}\n"
        f"  Title: {reminder.get('todoTitle')}\n"
        f"  Scheduled For: {reminder.get('scheduledFor')}\n"
        f"  Due At: {reminder.get('dueAt')}\n"
        f"  Course: {reminder.get('courseName') or 'No course'}\n"
        f"  Status: {reminder.get('status')}"
    )


@tool
def get_active_reminders() -> str:
    """
    Fetch the current user's active reminder deliveries.
    """
    try:
        reminders = request_json("GET", "/api/reminders/active") or []
        if not reminders:
            return sanitize_tool_output("No active reminders are due right now.")

        result = [f"Found {len(reminders)} active reminder(s):"]
        result.extend(_format_reminder(reminder) for reminder in reminders)
        return sanitize_tool_output("\n".join(result))
    except Exception as exc:
        return sanitize_tool_output(f"Error fetching active reminders: {exc}")


@tool
def get_reminder_rule() -> str:
    """
    Fetch the current popup reminder rule.
    """
    try:
        rule = request_json("GET", "/api/reminders/rules")
        return sanitize_tool_output(
            "Current reminder rule:\n" + _format_reminder_rule(rule)
        )
    except Exception as exc:
        return sanitize_tool_output(f"Error fetching reminder rule: {exc}")


@tool
def update_reminder_rule(
    offset_minutes: Optional[int] = None,
    enabled: Optional[bool] = None,
) -> str:
    """
    Update the popup reminder rule without needing to know the rule ID.

    Args:
        offset_minutes: Minutes before the due date. Use -1 for immediate reminders.
        enabled: Whether reminders should be enabled.
    """
    try:
        current_rule = request_json("GET", "/api/reminders/rules")
        if offset_minutes is None and enabled is None:
            return sanitize_tool_output(
                "No changes were provided.\n" + _format_reminder_rule(current_rule)
            )

        updated_rule = request_json(
            "PATCH",
            f"/api/reminders/rules/{current_rule.get('id')}",
            payload={
                "offsetMinutes": offset_minutes,
                "enabled": enabled,
            },
        )
        return sanitize_tool_output(
            "Updated reminder rule successfully:\n" + _format_reminder_rule(updated_rule)
        )
    except Exception as exc:
        return sanitize_tool_output(f"Error updating reminder rule: {exc}")


@tool
def dismiss_reminder(delivery_id: int) -> str:
    """
    Dismiss one active reminder delivery by ID.
    """
    try:
        updated_reminder = request_json(
            "PATCH",
            f"/api/reminders/{delivery_id}/dismiss",
        )
        return sanitize_tool_output(
            "Dismissed reminder successfully:\n" + _format_reminder(updated_reminder)
        )
    except Exception as exc:
        return sanitize_tool_output(f"Error dismissing reminder: {exc}")

from typing import Optional

from langchain_core.tools import tool

from app.tools.backend_client import (
    request_json,
    resolve_local_course_id,
    sanitize_tool_output,
)


def _format_todo(todo: dict) -> str:
    course_name = todo.get("courseName") or "No course"
    due_at = todo.get("dueAt") or "No due date"
    details = todo.get("details") or "No details"
    reminder_enabled = "yes" if todo.get("reminderEnabled") else "no"

    return (
        f"- Todo ID: {todo.get('id')}\n"
        f"  Title: {todo.get('title')}\n"
        f"  Status: {todo.get('status')}\n"
        f"  Priority: {todo.get('priority')}\n"
        f"  Due: {due_at}\n"
        f"  Course: {course_name}\n"
        f"  Reminder enabled: {reminder_enabled}\n"
        f"  Details: {details}"
    )


def _resolve_course_payload(
    canvas_course_id: int | None,
    course_name: str | None,
) -> tuple[int | None, str | None]:
    local_course_id = None
    if canvas_course_id is not None:
        local_course_id = resolve_local_course_id(canvas_course_id)
        if local_course_id is None:
            raise ValueError(f"Could not resolve Canvas course {canvas_course_id}")
    return local_course_id, course_name.strip() if course_name else None


def _find_todo(todo_id: int) -> dict:
    todos = request_json("GET", "/api/todos") or []
    todo = next((item for item in todos if item.get("id") == todo_id), None)
    if todo is None:
        raise ValueError(f"Todo {todo_id} was not found")
    return todo


@tool
def get_todos() -> str:
    """
    Fetch the current user's todo list.
    Use this tool before updating or deleting a todo when you need its ID.
    """
    try:
        todos = request_json("GET", "/api/todos") or []
        if not todos:
            return sanitize_tool_output("No todos found for the current user.")

        result = [f"Found {len(todos)} todo item(s):"]
        result.extend(_format_todo(todo) for todo in todos)
        return sanitize_tool_output("\n".join(result))
    except Exception as exc:
        return sanitize_tool_output(f"Error fetching todos: {exc}")


@tool
def create_todo(
    title: str,
    due_at: Optional[str] = None,
    details: Optional[str] = None,
    priority: str = "medium",
    reminder_enabled: bool = True,
    canvas_course_id: Optional[int] = None,
    course_name: Optional[str] = None,
) -> str:
    """
    Create a custom todo item for the current user.

    Args:
        title: Todo title
        due_at: ISO-8601 due date/time, e.g. 2026-04-24T18:00:00
        details: Optional notes or link
        priority: low, medium, or high
        reminder_enabled: Whether reminders should be enabled
        canvas_course_id: Optional Canvas course ID from the current course context
        course_name: Optional manual course name if no Canvas course ID is available
    """
    try:
        local_course_id, resolved_course_name = _resolve_course_payload(
            canvas_course_id,
            course_name,
        )
        payload = {
            "title": title.strip(),
            "details": details.strip() if details else None,
            "courseId": local_course_id,
            "courseName": resolved_course_name,
            "priority": priority.strip() if priority else "medium",
            "dueAt": due_at.strip() if due_at else None,
            "reminderEnabled": reminder_enabled,
        }
        created_todo = request_json("POST", "/api/todos", payload=payload)
        return sanitize_tool_output(
            "Created todo successfully:\n" + _format_todo(created_todo)
        )
    except Exception as exc:
        return sanitize_tool_output(f"Error creating todo: {exc}")


@tool
def update_todo(
    todo_id: int,
    title: Optional[str] = None,
    due_at: Optional[str] = None,
    details: Optional[str] = None,
    priority: Optional[str] = None,
    reminder_enabled: Optional[bool] = None,
    canvas_course_id: Optional[int] = None,
    course_name: Optional[str] = None,
    clear_due_at: bool = False,
    clear_course: bool = False,
) -> str:
    """
    Update a custom todo item.

    Args:
        todo_id: Todo ID from get_todos
        title: Updated title
        due_at: Updated ISO-8601 due date/time
        details: Updated notes or link
        priority: Updated priority
        reminder_enabled: Updated reminder toggle
        canvas_course_id: Updated Canvas course ID
        course_name: Updated manual course name
        clear_due_at: Set true to remove the due date
        clear_course: Set true to remove the course association
    """
    try:
        existing_todo = _find_todo(todo_id)
        local_course_id = existing_todo.get("courseId")
        resolved_course_name = existing_todo.get("courseName")

        if clear_course:
            local_course_id = None
            resolved_course_name = None
        elif canvas_course_id is not None or course_name is not None:
            local_course_id, resolved_course_name = _resolve_course_payload(
                canvas_course_id,
                course_name,
            )

        payload = {
            "title": title.strip() if title else existing_todo.get("title"),
            "details": details.strip() if details is not None else existing_todo.get("details"),
            "courseId": local_course_id,
            "courseName": resolved_course_name,
            "priority": priority.strip() if priority else existing_todo.get("priority"),
            "dueAt": None if clear_due_at else due_at.strip() if due_at else existing_todo.get("dueAt"),
            "reminderEnabled": (
                reminder_enabled
                if reminder_enabled is not None
                else existing_todo.get("reminderEnabled", True)
            ),
        }
        updated_todo = request_json("PUT", f"/api/todos/{todo_id}", payload=payload)
        return sanitize_tool_output(
            "Updated todo successfully:\n" + _format_todo(updated_todo)
        )
    except Exception as exc:
        return sanitize_tool_output(f"Error updating todo: {exc}")


@tool
def mark_todo_complete(todo_id: int) -> str:
    """
    Mark a todo item as completed.
    """
    try:
        updated_todo = request_json("PATCH", f"/api/todos/{todo_id}/complete")
        return sanitize_tool_output(
            "Marked todo complete:\n" + _format_todo(updated_todo)
        )
    except Exception as exc:
        return sanitize_tool_output(f"Error marking todo complete: {exc}")


@tool
def mark_todo_incomplete(todo_id: int) -> str:
    """
    Mark a todo item as incomplete again.
    """
    try:
        updated_todo = request_json("PATCH", f"/api/todos/{todo_id}/incomplete")
        return sanitize_tool_output(
            "Marked todo incomplete:\n" + _format_todo(updated_todo)
        )
    except Exception as exc:
        return sanitize_tool_output(f"Error marking todo incomplete: {exc}")


@tool
def delete_todo(todo_id: int) -> str:
    """
    Delete a todo item by ID.
    """
    try:
        request_json("DELETE", f"/api/todos/{todo_id}")
        return sanitize_tool_output(f"Deleted todo {todo_id} successfully.")
    except Exception as exc:
        return sanitize_tool_output(f"Error deleting todo: {exc}")

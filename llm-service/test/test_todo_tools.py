import os
import sys


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


from app.tools import todo_tools


def test_create_todo_resolves_canvas_course_before_post(monkeypatch):
    recorded = {}

    def fake_request_json(method, path, payload=None, timeout=10.0):
        recorded["method"] = method
        recorded["path"] = path
        recorded["payload"] = payload
        recorded["timeout"] = timeout
        return {
            "id": 41,
            "title": "Review lecture notes",
            "status": "pending",
            "priority": "high",
            "dueAt": "2026-05-02T18:30",
            "courseName": "CS 506",
            "details": "Summarize week 5",
            "reminderEnabled": True,
        }

    monkeypatch.setattr(todo_tools, "resolve_local_course_id", lambda canvas_course_id: 77)
    monkeypatch.setattr(todo_tools, "request_json", fake_request_json)
    monkeypatch.setattr(todo_tools, "sanitize_tool_output", lambda text: text)

    result = todo_tools.create_todo.invoke(
        {
            "title": "  Review lecture notes  ",
            "due_at": "2026-05-02T18:30",
            "details": "  Summarize week 5  ",
            "priority": "high",
            "reminder_enabled": True,
            "canvas_course_id": 500438,
        }
    )

    assert recorded["method"] == "POST"
    assert recorded["path"] == "/api/todos"
    assert recorded["payload"] == {
        "title": "Review lecture notes",
        "details": "Summarize week 5",
        "courseId": 77,
        "courseName": None,
        "priority": "high",
        "dueAt": "2026-05-02T18:30",
        "reminderEnabled": True,
    }
    assert "Created todo successfully:" in result
    assert "Course: CS 506" in result


def test_create_todo_surfaces_course_resolution_failures(monkeypatch):
    monkeypatch.setattr(todo_tools, "resolve_local_course_id", lambda canvas_course_id: None)
    monkeypatch.setattr(todo_tools, "sanitize_tool_output", lambda text: text)

    result = todo_tools.create_todo.invoke(
        {
            "title": "Review lecture notes",
            "canvas_course_id": 500438,
        }
    )

    assert result == "Error creating todo: Could not resolve Canvas course 500438"


def test_update_todo_reuses_existing_fields_and_supports_clear_flags(monkeypatch):
    calls = []
    existing_todo = {
        "id": 41,
        "title": "Review lecture notes",
        "status": "pending",
        "priority": "medium",
        "dueAt": "2026-05-02T18:30",
        "courseId": 77,
        "courseName": "CS 506",
        "details": "Summarize week 5",
        "reminderEnabled": True,
    }

    def fake_request_json(method, path, payload=None, timeout=10.0):
        calls.append((method, path, payload, timeout))
        if method == "GET":
            return [existing_todo]
        if method == "PUT":
            return {
                **existing_todo,
                **payload,
            }
        raise AssertionError(f"Unexpected request: {method} {path}")

    monkeypatch.setattr(todo_tools, "request_json", fake_request_json)
    monkeypatch.setattr(todo_tools, "sanitize_tool_output", lambda text: text)

    result = todo_tools.update_todo.invoke(
        {
            "todo_id": 41,
            "title": "Review lecture notes carefully",
            "clear_due_at": True,
            "clear_course": True,
            "reminder_enabled": False,
        }
    )

    assert calls[0][0:2] == ("GET", "/api/todos")
    assert calls[1][0:2] == ("PUT", "/api/todos/41")
    assert calls[1][2] == {
        "title": "Review lecture notes carefully",
        "details": "Summarize week 5",
        "courseId": None,
        "courseName": None,
        "priority": "medium",
        "dueAt": None,
        "reminderEnabled": False,
    }
    assert "Updated todo successfully:" in result
    assert "Reminder enabled: no" in result


def test_delete_todo_calls_delete_endpoint(monkeypatch):
    recorded = {}

    def fake_request_json(method, path, payload=None, timeout=10.0):
        recorded["method"] = method
        recorded["path"] = path
        recorded["payload"] = payload
        return None

    monkeypatch.setattr(todo_tools, "request_json", fake_request_json)
    monkeypatch.setattr(todo_tools, "sanitize_tool_output", lambda text: text)

    result = todo_tools.delete_todo.invoke({"todo_id": 41})

    assert recorded == {
        "method": "DELETE",
        "path": "/api/todos/41",
        "payload": None,
    }
    assert result == "Deleted todo 41 successfully."

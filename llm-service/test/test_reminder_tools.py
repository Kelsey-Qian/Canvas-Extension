import os
import sys


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


from app.tools import reminder_tools


def test_update_reminder_rule_reads_current_rule_then_patches_changes(monkeypatch):
    calls = []
    current_rule = {
        "id": 71,
        "channel": "in_app_popup",
        "offsetMinutes": 30,
        "enabled": True,
    }

    def fake_request_json(method, path, payload=None, timeout=10.0):
        calls.append((method, path, payload, timeout))
        if method == "GET":
            return current_rule
        if method == "PATCH":
            return {
                "id": 71,
                "channel": "in_app_popup",
                "offsetMinutes": 60,
                "enabled": False,
            }
        raise AssertionError(f"Unexpected request: {method} {path}")

    monkeypatch.setattr(reminder_tools, "request_json", fake_request_json)
    monkeypatch.setattr(reminder_tools, "sanitize_tool_output", lambda text: text)

    result = reminder_tools.update_reminder_rule.invoke(
        {
            "offset_minutes": 60,
            "enabled": False,
        }
    )

    assert calls[0][0:2] == ("GET", "/api/reminders/rules")
    assert calls[1][0:2] == ("PATCH", "/api/reminders/rules/71")
    assert calls[1][2] == {
        "offsetMinutes": 60,
        "enabled": False,
    }
    assert "Updated reminder rule successfully:" in result
    assert "Timing: 1 hour before the due date" in result


def test_update_reminder_rule_returns_existing_rule_when_no_changes_are_supplied(monkeypatch):
    monkeypatch.setattr(
        reminder_tools,
        "request_json",
        lambda method, path, payload=None, timeout=10.0: {
            "id": 71,
            "channel": "in_app_popup",
            "offsetMinutes": -1,
            "enabled": True,
        },
    )
    monkeypatch.setattr(reminder_tools, "sanitize_tool_output", lambda text: text)

    result = reminder_tools.update_reminder_rule.invoke({})

    assert result == (
        "No changes were provided.\n"
        "- Rule ID: 71\n"
        "  Channel: in_app_popup\n"
        "  Enabled: yes\n"
        "  Offset Minutes: -1\n"
        "  Timing: Immediately"
    )


def test_dismiss_reminder_calls_dismiss_endpoint(monkeypatch):
    recorded = {}

    def fake_request_json(method, path, payload=None, timeout=10.0):
        recorded["method"] = method
        recorded["path"] = path
        recorded["payload"] = payload
        return {
            "deliveryId": 91,
            "todoId": 41,
            "todoTitle": "Study for quiz",
            "scheduledFor": "2026-05-02T16:30",
            "dueAt": "2026-05-02T17:00",
            "courseName": "CS 506",
            "status": "dismissed",
        }

    monkeypatch.setattr(reminder_tools, "request_json", fake_request_json)
    monkeypatch.setattr(reminder_tools, "sanitize_tool_output", lambda text: text)

    result = reminder_tools.dismiss_reminder.invoke({"delivery_id": 91})

    assert recorded == {
        "method": "PATCH",
        "path": "/api/reminders/91/dismiss",
        "payload": None,
    }
    assert "Dismissed reminder successfully:" in result
    assert "Status: dismissed" in result

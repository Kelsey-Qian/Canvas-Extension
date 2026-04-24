import os
import sys


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


from app.services.chat_service import ChatService


def _build_service() -> ChatService:
    return ChatService.__new__(ChatService)


def _tool_message(content):
    tool_message_type = type("ToolMessage", (), {})
    message = tool_message_type()
    message.content = content
    return message


def _human_message(content):
    human_message_type = type("HumanMessage", (), {})
    message = human_message_type()
    message.content = content
    return message


def test_build_ui_effects_deduplicates_refresh_targets_from_todo_mutations():
    service = _build_service()

    effects = service._build_ui_effects(
        [
            _tool_message("Created todo successfully:\n- Todo ID: 41"),
            _tool_message("Marked todo complete:\n- Todo ID: 41"),
        ]
    )

    assert effects == [
        {"target": "reminder", "action": "refresh"},
        {"target": "todo", "action": "refresh"},
    ]


def test_build_ui_effects_reads_text_blocks_and_ignores_non_tool_messages():
    service = _build_service()

    effects = service._build_ui_effects(
        [
            _human_message("Ignore this assistant-visible text."),
            _tool_message(
                [
                    {"type": "text", "text": "Updated reminder rule successfully:\n- Rule ID: 71"},
                    {"type": "image", "text": "not used"},
                ]
            ),
        ]
    )

    assert effects == [
        {"target": "reminder", "action": "refresh"},
    ]


def test_normalize_thread_id_handles_blank_and_placeholder_values():
    service = _build_service()

    assert service._normalize_thread_id(None) is None
    assert service._normalize_thread_id("   ") is None
    assert service._normalize_thread_id("null") is None
    assert service._normalize_thread_id("undefined") is None
    assert service._normalize_thread_id(" 17 ") == "17"

import os
import sys


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


from app.services.chat_service import ChatService


def _build_service() -> ChatService:
    return ChatService.__new__(ChatService)


def test_task_management_request_is_not_treated_as_email_flow():
    service = _build_service()

    assert service._is_task_management_request(
        "Todo 에 오후 4시 당일자로 일정 추가해줘"
    )
    assert service._resolve_email_draft_request(
        canvas_course_id=None,
        message="Todo 에 오후 4시 당일자로 일정 추가해줘",
        recent_thread_messages=[
            {"role": "assistant", "content": "어느 과목의 이메일을 작성할까요?"},
            {"role": "user", "content": "swanson 교수 이메일 작성해줘"},
        ],
        context_type="general",
        page_url="https://canvas.wisc.edu/calendar",
        page_context=None,
    ).direct_response is None


def test_email_course_clarification_only_continues_for_course_like_replies():
    service = _build_service()
    service._fetch_available_courses = lambda force_sync=False: []

    assert service._looks_like_email_course_selection_reply(
        500438,
        "this course",
    )
    assert not service._looks_like_email_course_selection_reply(
        None,
        "Todo 에 오후 4시 당일자로 일정 추가해줘",
    )

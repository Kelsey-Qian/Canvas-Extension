import os
import sys


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


from app.request_context import request_context
from app.services.page_context_policy import (
    should_include_page_context_for_specialized_draft,
)
from app.tools import page_tools


def test_should_include_page_context_only_for_explicit_page_references():
    assert should_include_page_context_for_specialized_draft(
        "Use this page to write the email."
    )
    assert should_include_page_context_for_specialized_draft(
        "\uc774 \ud654\uba74 \ubcf4\uace0 \uad50\uc218\ub2d8\uaed8 \uba54\uc77c \uc368\uc918."
    )

    assert not should_include_page_context_for_specialized_draft(
        "Swanson \uad50\uc218\ud55c\ud14c \uc774\uba54\uc77c \uc791\uc131\ud574\uc918."
    )
    assert not should_include_page_context_for_specialized_draft(
        "\ub0b4\uc77c \uc218\uc5c5 \uac00\uc57c \ud558\ub294\uc9c0 \ubb3c\uc5b4\ubcf4\ub294 \uba54\uc77c \uc368\uc918."
    )


def test_current_canvas_page_tool_reads_request_scoped_page_context(monkeypatch):
    monkeypatch.setattr(page_tools, "sanitize_tool_output", lambda text: text)

    with request_context(
        "token",
        context_type="course",
        page_url="https://canvas.wisc.edu/courses/123",
        page_context="Visible assignment and announcement content.",
        canvas_course_id=123,
    ):
        result = page_tools.get_current_canvas_page.invoke({})

    assert "Current Canvas page inspection:" in result
    assert "Context type: course" in result
    assert "Canvas course ID: 123" in result
    assert "Visible assignment and announcement content." in result

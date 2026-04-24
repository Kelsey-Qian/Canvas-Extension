import os
import sys


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


from app.services.assistant_payloads import (
    build_display_content,
    build_stored_assistant_message,
    parse_assistant_payload,
    parse_stored_assistant_message,
)


def test_parse_email_draft_payload_extracts_recipient():
    content = (
        "EMAIL_RECIPIENT\n"
        "Name: Scott Swanson\n"
        "Email: swanson@wisc.edu\n"
        "Role: instructor\n"
        "END_EMAIL_RECIPIENT\n"
        "EMAIL_DRAFT\n"
        "Subject: Project question\n"
        "Body:\n"
        "Dear Professor Swanson,\n\nCould you clarify the milestone?\n"
        "END_EMAIL_DRAFT"
    )

    payload = parse_assistant_payload(content)

    assert payload == {
        "type": "email_draft",
        "subject": "Project question",
        "title": None,
        "body": "Dear Professor Swanson,\n\nCould you clarify the milestone?",
        "recipient": {
            "name": "Scott Swanson",
            "email": "swanson@wisc.edu",
            "role": "instructor",
        },
        "course": None,
    }


def test_parse_piazza_draft_payload_extracts_course_metadata():
    content = (
        "PIAZZA_COURSE\n"
        "CanvasCourseId: 500438\n"
        "CourseName: CS 506\n"
        "PiazzaCanvasUrl: https://canvas.example/courses/500438/external_tools/1\n"
        "END_PIAZZA_COURSE\n"
        "PIAZZA_DRAFT\n"
        "Title: Question about project 1\n"
        "Body:\n"
        "Could someone clarify the milestone requirements?\n"
        "END_PIAZZA_DRAFT"
    )

    payload = parse_assistant_payload(content)

    assert payload == {
        "type": "piazza_draft",
        "subject": None,
        "title": "Question about project 1",
        "body": "Could someone clarify the milestone requirements?",
        "recipient": None,
        "course": {
            "canvasCourseId": 500438,
            "courseName": "CS 506",
            "piazzaCanvasUrl": "https://canvas.example/courses/500438/external_tools/1",
        },
    }


def test_build_display_content_returns_human_summary_for_email_draft():
    payload = {
        "type": "email_draft",
        "subject": "Project question",
        "title": None,
        "body": "Body",
        "recipient": {
            "name": "Scott Swanson",
            "email": "swanson@wisc.edu",
            "role": "instructor",
        },
        "course": None,
    }

    display_content = build_display_content("raw", payload)

    assert (
        display_content
        == "I've prepared an email draft for Scott Swanson. Review it below before opening your mail composer."
    )


def test_build_and_parse_stored_assistant_message_round_trip():
    payload = {
        "type": "piazza_draft",
        "subject": None,
        "title": "Question about project 1",
        "body": "Could someone clarify the milestone requirements?",
        "recipient": None,
        "course": {
            "canvasCourseId": 500438,
            "courseName": "CS 506",
            "piazzaCanvasUrl": "https://canvas.example/courses/500438/external_tools/1",
        },
    }

    stored_message = build_stored_assistant_message(
        "I've prepared a Piazza draft for CS 506. Review it below before opening Piazza.",
        payload,
    )
    display_content, parsed_payload = parse_stored_assistant_message(stored_message)

    assert (
        display_content
        == "I've prepared a Piazza draft for CS 506. Review it below before opening Piazza."
    )
    assert parsed_payload == payload

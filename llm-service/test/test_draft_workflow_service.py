import json
import os
import sys


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


from app.services.draft_schemas import (
    DraftWorkflowPlan,
    EmailDraftDecision,
    PiazzaDraftResult,
)
from app.services.draft_workflow_service import ContactCandidate, DraftWorkflowService
from app.llm.phi_middleware import deanonymize_from_llm, phi_session


class _StubModel:
    def __init__(self, response):
        self.response = response
        self.calls = 0
        self.last_args = None
        self.last_kwargs = None

    def invoke(self, *_args, **_kwargs):
        self.calls += 1
        self.last_args = _args
        self.last_kwargs = _kwargs
        return self.response


def _build_service() -> DraftWorkflowService:
    service = DraftWorkflowService.__new__(DraftWorkflowService)
    service.email_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Draft an email asking for help with the project.",
            resolved_canvas_course_id=None,
            needs_course_clarification=True,
            course_clarification_message="Which course should I draft this email for?",
            should_include_page_context=False,
        )
    )
    service.piazza_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Write a Piazza post asking when project 1 is due.",
            resolved_canvas_course_id=None,
            needs_course_clarification=True,
            course_clarification_message="Which course should I post this Piazza draft to?",
            should_include_page_context=False,
        )
    )
    service.email_drafter = _StubModel(
        EmailDraftDecision(
            status="clarify_recipient",
            clarification_message="Which stored contact should I draft this email to?",
        )
    )
    service.piazza_drafter = _StubModel(
        PiazzaDraftResult(
            title="Question about project 1",
            body="Could someone clarify the milestone requirements?",
        )
    )
    service._get_recent_thread_messages = lambda: []
    return service


def test_build_email_draft_prompts_for_course_when_unknown():
    service = _build_service()
    service._fetch_available_courses = lambda force_sync=False: []

    result = service.build_email_draft("Draft an email asking for help with the project.")

    assert result.assistant_payload is None
    assert "Which course should I draft this email for?" in result.content


def test_build_email_draft_rewrites_llm_course_clarification_with_safe_course_list():
    service = _build_service()
    service.email_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Email draft",
            resolved_canvas_course_id=None,
            needs_course_clarification=True,
            course_clarification_message="Which course should I use: 500438 or 500439?",
            should_include_page_context=False,
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
        },
        {
            "canvasCourseId": 500439,
            "name": "CS 540",
            "courseCode": "COMPSCI 540",
        },
    ]

    result = service.build_email_draft("Email draft")

    assert "Which course should I draft this email for?" in result.content
    assert "500438" not in result.content
    assert "500439" not in result.content


def test_build_email_draft_prompts_for_recipient_when_ambiguous():
    service = _build_service()
    service.email_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Draft an email asking about the project milestone.",
            resolved_canvas_course_id=500438,
            needs_course_clarification=False,
            course_clarification_message=None,
            should_include_page_context=False,
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
        }
    ]
    service._fetch_course_contact_info = lambda canvas_course_id: {
        "courseName": "CS 506",
        "preferredContactMethod": "email",
        "preferredContactNotes": None,
        "instructors": [
            {"name": "Scott Swanson", "email": "swanson@wisc.edu"},
            {"name": "Jane Doe", "email": "jane@wisc.edu"},
        ],
        "tas": [],
    }

    result = service.build_email_draft(
        "Draft an email asking about the project milestone.",
        canvas_course_id=500438,
    )

    assert result.assistant_payload is None
    assert "Which stored contact should I draft this email to?" in result.content


def test_build_email_draft_returns_structured_payload_when_contact_resolved():
    service = _build_service()
    service.email_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Draft an email to Professor Swanson asking for clarification.",
            resolved_canvas_course_id=500438,
            needs_course_clarification=False,
            course_clarification_message=None,
            should_include_page_context=False,
        )
    )
    service.email_drafter = _StubModel(
        EmailDraftDecision(
            status="draft",
            selected_contact_id="contact_1",
            subject="Project clarification",
            body="Dear Scott Swanson,\n\nCould you clarify the milestone?\n\nBest,\n[Your Name]",
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
        }
    ]
    service._fetch_course_contact_info = lambda canvas_course_id: {
        "courseName": "CS 506",
        "preferredContactMethod": "email",
        "preferredContactNotes": "Email the instructor for project issues.",
        "instructors": [
            {"name": "Scott Swanson", "email": "swanson@wisc.edu"},
        ],
        "tas": [],
    }

    result = service.build_email_draft(
        "Draft an email to Professor Swanson asking for clarification.",
        canvas_course_id=500438,
    )

    assert result.assistant_payload == {
        "type": "email_draft",
        "subject": "Project clarification",
        "title": None,
        "body": "Dear Professor Swanson,\n\nCould you clarify the milestone?\n\nBest,\n[Your Name]",
        "recipient": {
            "name": "Scott Swanson",
            "email": "swanson@wisc.edu",
            "role": "instructor",
        },
        "course": None,
    }
    assert result.content.startswith("I've prepared an email draft for ")
    assert "Review it below before opening your mail composer." in result.content


def test_build_email_draft_uses_llm_planner_and_drafter():
    service = _build_service()
    service.email_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="CS 506 professor email draft please. It is for Scott Swanson about the final demo.",
            resolved_canvas_course_id=500438,
            needs_course_clarification=False,
            course_clarification_message=None,
            should_include_page_context=False,
        )
    )
    service.email_drafter = _StubModel(
        EmailDraftDecision(
            status="draft",
            selected_contact_id="contact_1",
            subject="Question about the final demo",
            body="Dear Scott Swanson,\n\nI had a question about the final demo.\n\nBest,\n[Your Name]",
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
        }
    ]
    service._fetch_course_contact_info = lambda canvas_course_id: {
        "courseName": "CS 506",
        "preferredContactMethod": "email",
        "preferredContactNotes": None,
        "instructors": [
            {"name": "Scott Swanson", "email": "swanson@wisc.edu"},
            {"name": "Mouna Kacem", "email": "ayaribenhadj@wisc.edu"},
        ],
        "tas": [],
    }

    result = service.build_email_draft(
        "CS 506 professor email draft please. It is for Scott Swanson about the final demo.",
        canvas_course_id=500438,
    )

    assert service.email_workflow_planner.calls == 1
    assert service.email_drafter.calls == 1
    assert result.assistant_payload["recipient"]["email"] == "swanson@wisc.edu"


def test_build_email_draft_preselects_exact_english_full_name():
    service = _build_service()
    service.email_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Please draft an email to Scott Swanson about the final demo.",
            resolved_canvas_course_id=500438,
            needs_course_clarification=False,
            course_clarification_message=None,
            should_include_page_context=False,
        )
    )
    service.email_drafter = _StubModel(
        EmailDraftDecision(
            status="draft",
            selected_contact_id="contact_1",
            subject="Final demo question",
            body="Could you clarify the final demo expectations?\n\nBest,\n[Your Name]",
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
        }
    ]
    service._fetch_course_contact_info = lambda canvas_course_id: {
        "courseName": "CS 506",
        "preferredContactMethod": "email",
        "preferredContactNotes": None,
        "instructors": [
            {"name": "Scott Swanson", "email": "swanson@wisc.edu"},
            {"name": "Mouna Kacem", "email": "ayaribenhadj@wisc.edu"},
        ],
        "tas": [],
    }

    result = service.build_email_draft(
        "Please draft an email to Scott Swanson about the final demo.",
        canvas_course_id=500438,
    )
    human_message = next(
        message[1]
        for message in service.email_drafter.last_args[0]
        if message[0] == "human"
    )
    payload = json.loads(human_message)

    assert payload["preselected_contact_id"] == "contact_1"
    assert [contact["contact_id"] for contact in payload["stored_contacts"]] == [
        "contact_1"
    ]
    assert result.assistant_payload["recipient"]["email"] == "swanson@wisc.edu"


def test_build_email_draft_preselects_professor_surname_in_english():
    service = _build_service()
    service.email_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Draft an email to Professor Swanson about the final demo.",
            resolved_canvas_course_id=500438,
            needs_course_clarification=False,
            course_clarification_message=None,
            should_include_page_context=False,
        )
    )
    service.email_drafter = _StubModel(
        EmailDraftDecision(
            status="draft",
            selected_contact_id="contact_1",
            subject="Final demo question",
            body="Could you clarify the final demo expectations?\n\nBest,\n[Your Name]",
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
        }
    ]
    service._fetch_course_contact_info = lambda canvas_course_id: {
        "courseName": "CS 506",
        "preferredContactMethod": "email",
        "preferredContactNotes": None,
        "instructors": [
            {"name": "Scott Swanson", "email": "swanson@wisc.edu"},
            {"name": "Mouna Kacem", "email": "ayaribenhadj@wisc.edu"},
        ],
        "tas": [
            {"name": "Alex Kim", "email": "alex.kim@wisc.edu"},
        ],
    }

    result = service.build_email_draft(
        "Draft an email to Professor Swanson about the final demo.",
        canvas_course_id=500438,
    )
    human_message = next(
        message[1]
        for message in service.email_drafter.last_args[0]
        if message[0] == "human"
    )
    payload = json.loads(human_message)

    assert payload["preselected_contact_id"] == "contact_1"
    assert [contact["contact_id"] for contact in payload["stored_contacts"]] == [
        "contact_1"
    ]
    assert result.assistant_payload["recipient"]["name"] == "Scott Swanson"


def test_build_email_draft_keeps_ambiguous_english_surname_for_llm_clarification():
    service = _build_service()
    service.email_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Draft an email to Professor Kim about the final demo.",
            resolved_canvas_course_id=500438,
            needs_course_clarification=False,
            course_clarification_message=None,
            should_include_page_context=False,
        )
    )
    service.email_drafter = _StubModel(
        EmailDraftDecision(
            status="clarify_recipient",
            clarification_message="Which stored contact should I draft this email to?",
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
        }
    ]
    service._fetch_course_contact_info = lambda canvas_course_id: {
        "courseName": "CS 506",
        "preferredContactMethod": "email",
        "preferredContactNotes": None,
        "instructors": [
            {"name": "Alex Kim", "email": "alex.kim@wisc.edu"},
            {"name": "Brian Kim", "email": "brian.kim@wisc.edu"},
        ],
        "tas": [],
    }

    result = service.build_email_draft(
        "Draft an email to Professor Kim about the final demo.",
        canvas_course_id=500438,
    )
    human_message = next(
        message[1]
        for message in service.email_drafter.last_args[0]
        if message[0] == "human"
    )
    payload = json.loads(human_message)

    assert payload["preselected_contact_id"] is None
    assert [contact["contact_id"] for contact in payload["stored_contacts"]] == [
        "contact_1",
        "contact_2",
    ]
    assert "Which stored contact should I draft this email to?" in result.content


def test_build_email_draft_rewrites_llm_contact_id_clarification_with_names():
    service = _build_service()
    service.email_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="CS 506",
            resolved_canvas_course_id=500438,
            needs_course_clarification=False,
            course_clarification_message=None,
            should_include_page_context=False,
        )
    )
    service.email_drafter = _StubModel(
        EmailDraftDecision(
            status="clarify_recipient",
            clarification_message="Which instructor should I email for CS 506: contact_1 or contact_2?",
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
        }
    ]
    service._fetch_course_contact_info = lambda canvas_course_id: {
        "courseName": "CS 506",
        "preferredContactMethod": "email",
        "preferredContactNotes": None,
        "instructors": [
            {"name": "Scott Swanson", "email": "swanson@wisc.edu"},
            {"name": "Mouna Kacem", "email": "mouna@wisc.edu"},
        ],
        "tas": [],
    }

    with phi_session():
        result = service.build_email_draft(
            "CS 506",
            canvas_course_id=500438,
        )
        user_facing_content = deanonymize_from_llm(result.content) or result.content

    assert "Scott Swanson" in user_facing_content
    assert "Mouna Kacem" in user_facing_content
    assert "contact_1" not in user_facing_content
    assert "contact_2" not in user_facing_content


def test_build_contact_greeting_falls_back_to_email_local_part_when_name_missing():
    service = _build_service()

    greeting = service._build_contact_greeting(
        ContactCandidate(
            contact_id="contact_1",
            name=None,
            email="scott.swanson@wisc.edu",
            role="instructor",
        )
    )

    assert greeting == "Dear Professor Swanson,"


def test_build_piazza_draft_prompts_for_course_when_unknown():
    service = _build_service()
    service._fetch_available_courses = lambda force_sync=False: []

    result = service.build_piazza_draft(
        "Write a Piazza post asking when project 1 is due."
    )

    assert result.assistant_payload is None
    assert "Which course should I post this Piazza draft to?" in result.content


def test_build_piazza_draft_rewrites_llm_course_clarification_with_safe_course_list():
    service = _build_service()
    service.piazza_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Piazza draft",
            resolved_canvas_course_id=None,
            needs_course_clarification=True,
            course_clarification_message="Should I use course 500438?",
            should_include_page_context=False,
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
        }
    ]

    result = service.build_piazza_draft("Piazza draft")

    assert "Which course should I post this Piazza draft to?" in result.content
    assert "500438" not in result.content


def test_build_piazza_draft_returns_unavailable_message_when_course_has_no_piazza():
    service = _build_service()
    service.piazza_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Write a Piazza post asking when project 1 is due.",
            resolved_canvas_course_id=500438,
            needs_course_clarification=False,
            course_clarification_message=None,
            should_include_page_context=False,
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
            "piazzaEnabled": False,
            "piazzaCanvasUrl": None,
        }
    ]

    result = service.build_piazza_draft(
        "Write a Piazza post asking when project 1 is due.",
        canvas_course_id=500438,
    )

    assert result.assistant_payload is None
    assert "does not have Piazza registered in Canvas" in result.content


def test_build_piazza_draft_returns_structured_payload_when_course_is_resolved():
    service = _build_service()
    service.piazza_workflow_planner = _StubModel(
        DraftWorkflowPlan(
            effective_user_request="Write a Piazza post asking when project 1 is due.",
            resolved_canvas_course_id=500438,
            needs_course_clarification=False,
            course_clarification_message=None,
            should_include_page_context=False,
        )
    )
    service._fetch_available_courses = lambda force_sync=False: [
        {
            "canvasCourseId": 500438,
            "name": "CS 506",
            "courseCode": "COMPSCI 506",
            "piazzaEnabled": True,
            "piazzaCanvasUrl": "https://canvas.example/courses/500438/external_tools/1",
        }
    ]
    service._fetch_course_contact_info = lambda canvas_course_id: {
        "courseName": "CS 506",
        "preferredContactMethod": "Piazza",
        "preferredContactNotes": "Use Piazza before email.",
        "instructors": [],
        "tas": [],
    }

    result = service.build_piazza_draft(
        "Write a Piazza post asking when project 1 is due.",
        canvas_course_id=500438,
    )

    assert result.assistant_payload == {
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
    assert "I've prepared a Piazza draft for CS 506." in result.content

import json
import re
from dataclasses import dataclass
from typing import Any

import httpx
from langchain_openai import ChatOpenAI
from pydantic import BaseModel

from app.core.config import settings
from app.database import SessionLocal
from app.llm.phi_middleware import anonymize_for_llm, deanonymize_from_llm
from app.models import ChatMessage
from app.prompts.email_prompt import (
    EMAIL_DRAFT_GENERATION_PROMPT,
    EMAIL_WORKFLOW_PLANNER_PROMPT,
)
from app.prompts.piazza_prompt import (
    PIAZZA_DRAFT_GENERATION_PROMPT,
    PIAZZA_WORKFLOW_PLANNER_PROMPT,
)
from app.request_context import (
    get_canvas_context_type,
    get_canvas_course_id,
    get_canvas_page_context,
    get_canvas_page_url,
    get_thread_id,
)
from app.services.assistant_payloads import (
    build_display_content,
    parse_stored_assistant_message,
)
from app.services.draft_schemas import (
    DraftWorkflowPlan,
    EmailDraftDecision,
    PiazzaDraftResult,
)
from app.tools.backend_client import (
    SPRING_BOOT_URL,
    build_backend_headers,
    sanitize_tool_output,
)

PAGE_CONTEXT_MAX_CHARS = 4000


@dataclass
class ContactCandidate:
    contact_id: str
    name: str | None
    email: str | None
    role: str


@dataclass
class ResolvedCourse:
    canvas_course_id: int
    course_name: str
    course_code: str | None = None
    piazza_enabled: bool | None = None
    piazza_canvas_url: str | None = None


@dataclass
class DraftWorkflowResult:
    content: str
    assistant_payload: dict[str, Any] | None = None


@dataclass
class RecipientMatchResult:
    selected_contact: ContactCandidate | None
    candidate_contacts: list[ContactCandidate]


class DraftWorkflowService:
    def __init__(self):
        planner_model = ChatOpenAI(
            model=settings.model_name,
            temperature=0,
        )
        draft_model = ChatOpenAI(
            model=settings.model_name,
            temperature=0.3,
        )
        self.email_workflow_planner = planner_model.with_structured_output(
            DraftWorkflowPlan
        )
        self.piazza_workflow_planner = planner_model.with_structured_output(
            DraftWorkflowPlan
        )
        self.email_drafter = draft_model.with_structured_output(EmailDraftDecision)
        self.piazza_drafter = draft_model.with_structured_output(PiazzaDraftResult)

    def build_email_draft(
        self,
        user_request: str,
        *,
        recipient_hint: str | None = None,
        course_hint: str | None = None,
        canvas_course_id: int | None = None,
    ) -> DraftWorkflowResult:
        recent_thread_messages = self._get_recent_thread_messages()
        effective_canvas_course_id = (
            canvas_course_id if canvas_course_id is not None else get_canvas_course_id()
        )
        courses = self._load_available_courses()
        current_page_course = self._resolve_current_page_course(
            courses,
            effective_canvas_course_id,
        )

        plan = self._plan_email_workflow(
            user_request=user_request,
            recipient_hint=recipient_hint,
            course_hint=course_hint,
            recent_thread_messages=recent_thread_messages,
            courses=courses,
            current_page_course=current_page_course,
        )
        resolved_course = self._resolve_planned_course(
            courses,
            plan.resolved_canvas_course_id,
        )
        if plan.needs_course_clarification or resolved_course is None:
            clarification_message = (
                plan.course_clarification_message
                or self._build_choose_email_course_response(user_request, courses)
            )
            return DraftWorkflowResult(
                content=sanitize_tool_output(clarification_message)
            )

        contact_info = self._fetch_course_contact_info(resolved_course.canvas_course_id)
        if not contact_info:
            return DraftWorkflowResult(
                content=sanitize_tool_output(
                    f"I couldn't load the stored contact info for "
                    f"{resolved_course.course_name}."
                )
            )

        contacts = self._build_contact_candidates(contact_info)
        if not contacts:
            return DraftWorkflowResult(
                content=sanitize_tool_output(
                    f"I couldn't find any stored instructor or TA contacts for "
                    f"{resolved_course.course_name} yet."
                )
            )

        recipient_match = self._match_english_recipient(
            effective_user_request=plan.effective_user_request,
            recipient_hint=recipient_hint,
            contacts=contacts,
        )
        candidate_contacts = recipient_match.candidate_contacts or contacts

        email_decision = self._generate_email_draft_decision(
            effective_user_request=plan.effective_user_request,
            recipient_hint=recipient_hint,
            recent_thread_messages=recent_thread_messages,
            resolved_course=resolved_course,
            contact_info=contact_info,
            contacts=candidate_contacts,
            preselected_contact=recipient_match.selected_contact,
            include_page_context=plan.should_include_page_context,
        )
        if (
            recipient_match.selected_contact is not None
            and email_decision.status == "draft"
        ):
            email_decision.selected_contact_id = recipient_match.selected_contact.contact_id
        if (
            email_decision.status == "clarify_recipient"
            or not email_decision.selected_contact_id
        ):
            clarification_message = (
                self._deanonymize_text(email_decision.clarification_message)
                or self._build_choose_recipient_response(candidate_contacts)
            )
            return DraftWorkflowResult(
                content=sanitize_tool_output(clarification_message)
            )

        selected_contact = next(
            (
                contact
                for contact in contacts
                if contact.contact_id == email_decision.selected_contact_id
            ),
            None,
        )
        if selected_contact is None:
            return DraftWorkflowResult(
                content=sanitize_tool_output(self._build_choose_recipient_response(contacts))
            )

        if not selected_contact.email:
            return DraftWorkflowResult(
                content=sanitize_tool_output(
                    self._build_missing_email_response(selected_contact)
                )
            )

        recipient_name = self._resolve_contact_display_name(selected_contact)
        subject = self._deanonymize_text(email_decision.subject).strip()
        body = self._normalize_email_body(
            self._deanonymize_text(email_decision.body),
            selected_contact,
        )
        if not subject or not body.strip():
            return DraftWorkflowResult(
                content=sanitize_tool_output(
                    "I couldn't prepare that email draft just yet. Please try again."
                )
            )

        assistant_payload = {
            "type": "email_draft",
            "subject": subject,
            "title": None,
            "body": body.strip(),
            "recipient": {
                "name": recipient_name,
                "email": selected_contact.email,
                "role": selected_contact.role,
            },
            "course": None,
        }
        return DraftWorkflowResult(
            content=sanitize_tool_output(
                build_display_content(None, assistant_payload)
            ),
            assistant_payload=assistant_payload,
        )

    def build_piazza_draft(
        self,
        user_request: str,
        *,
        course_hint: str | None = None,
        canvas_course_id: int | None = None,
    ) -> DraftWorkflowResult:
        recent_thread_messages = self._get_recent_thread_messages()
        effective_canvas_course_id = (
            canvas_course_id if canvas_course_id is not None else get_canvas_course_id()
        )
        courses = self._load_available_courses()
        current_page_course = self._resolve_current_page_course(
            courses,
            effective_canvas_course_id,
            require_piazza_refresh=True,
        )

        plan = self._plan_piazza_workflow(
            user_request=user_request,
            course_hint=course_hint,
            recent_thread_messages=recent_thread_messages,
            courses=courses,
            current_page_course=current_page_course,
        )
        resolved_course = self._resolve_planned_course(
            courses,
            plan.resolved_canvas_course_id,
            require_piazza_refresh=True,
        )
        if plan.needs_course_clarification or resolved_course is None:
            clarification_message = (
                plan.course_clarification_message
                or self._build_choose_piazza_course_response(user_request, courses)
            )
            return DraftWorkflowResult(
                content=sanitize_tool_output(clarification_message)
            )

        if resolved_course.piazza_enabled is False or (
            resolved_course.piazza_enabled is None
            and not resolved_course.piazza_canvas_url
        ):
            return DraftWorkflowResult(
                content=sanitize_tool_output(
                    self._build_piazza_not_available_response(
                        resolved_course,
                        user_request,
                    )
                )
            )

        contact_info = self._fetch_course_contact_info(resolved_course.canvas_course_id)
        draft_result = self._generate_piazza_draft(
            effective_user_request=plan.effective_user_request,
            recent_thread_messages=recent_thread_messages,
            resolved_course=resolved_course,
            contact_info=contact_info,
            include_page_context=plan.should_include_page_context,
        )

        title = self._deanonymize_text(draft_result.title).strip()
        body = self._deanonymize_text(draft_result.body).strip()
        if not title or not body:
            return DraftWorkflowResult(
                content=sanitize_tool_output(
                    "I couldn't prepare that Piazza draft just yet. Please try again."
                )
            )

        assistant_payload = {
            "type": "piazza_draft",
            "subject": None,
            "title": title,
            "body": body,
            "recipient": None,
            "course": {
                "canvasCourseId": resolved_course.canvas_course_id,
                "courseName": resolved_course.course_name,
                "piazzaCanvasUrl": resolved_course.piazza_canvas_url,
            },
        }
        return DraftWorkflowResult(
            content=sanitize_tool_output(
                build_display_content(None, assistant_payload)
            ),
            assistant_payload=assistant_payload,
        )

    def _plan_email_workflow(
        self,
        *,
        user_request: str,
        recipient_hint: str | None,
        course_hint: str | None,
        recent_thread_messages: list[dict[str, str]],
        courses: list[dict],
        current_page_course: ResolvedCourse | None,
    ) -> DraftWorkflowPlan:
        payload = self._build_workflow_plan_payload(
            user_request=user_request,
            course_hint=course_hint,
            recipient_hint=recipient_hint,
            recent_thread_messages=recent_thread_messages,
            courses=courses,
            current_page_course=current_page_course,
        )
        fallback_message = self._build_choose_email_course_response(user_request, courses)
        return self._invoke_plan(
            runnable=self.email_workflow_planner,
            prompt=EMAIL_WORKFLOW_PLANNER_PROMPT,
            payload=payload,
            fallback_message=fallback_message,
            fallback_course=current_page_course,
            user_request=user_request,
        )

    def _plan_piazza_workflow(
        self,
        *,
        user_request: str,
        course_hint: str | None,
        recent_thread_messages: list[dict[str, str]],
        courses: list[dict],
        current_page_course: ResolvedCourse | None,
    ) -> DraftWorkflowPlan:
        payload = self._build_workflow_plan_payload(
            user_request=user_request,
            course_hint=course_hint,
            recipient_hint=None,
            recent_thread_messages=recent_thread_messages,
            courses=courses,
            current_page_course=current_page_course,
        )
        fallback_message = self._build_choose_piazza_course_response(
            user_request,
            courses,
        )
        return self._invoke_plan(
            runnable=self.piazza_workflow_planner,
            prompt=PIAZZA_WORKFLOW_PLANNER_PROMPT,
            payload=payload,
            fallback_message=fallback_message,
            fallback_course=current_page_course,
            user_request=user_request,
        )

    def _build_workflow_plan_payload(
        self,
        *,
        user_request: str,
        course_hint: str | None,
        recipient_hint: str | None,
        recent_thread_messages: list[dict[str, str]],
        courses: list[dict],
        current_page_course: ResolvedCourse | None,
    ) -> dict[str, Any]:
        prior_context = self._exclude_current_user_message(
            recent_thread_messages,
            user_request,
        )
        return {
            "latest_user_request": anonymize_for_llm(user_request) or user_request,
            "course_hint": anonymize_for_llm(course_hint) or course_hint,
            "recipient_hint": anonymize_for_llm(recipient_hint) or recipient_hint,
            "recent_thread_messages": [
                {
                    "role": item["role"],
                    "content": anonymize_for_llm(item["content"]) or item["content"],
                }
                for item in prior_context[-6:]
                if item["content"] and not item["content"].isspace()
            ],
            "available_courses": [
                {
                    "canvas_course_id": course.get("canvasCourseId"),
                    "name": course.get("name"),
                    "course_code": course.get("courseCode"),
                    "piazza_enabled": course.get("piazzaEnabled"),
                    "piazza_canvas_url": course.get("piazzaCanvasUrl"),
                    "is_current_page_course": (
                        current_page_course is not None
                        and course.get("canvasCourseId")
                        == current_page_course.canvas_course_id
                    ),
                }
                for course in courses
            ],
            "current_page_course": (
                {
                    "canvas_course_id": current_page_course.canvas_course_id,
                    "name": current_page_course.course_name,
                    "course_code": current_page_course.course_code,
                    "piazza_enabled": current_page_course.piazza_enabled,
                    "piazza_canvas_url": current_page_course.piazza_canvas_url,
                }
                if current_page_course
                else None
            ),
            "canvas_page": {
                "context_type": get_canvas_context_type(),
                "page_url": get_canvas_page_url(),
                "has_page_context": bool(get_canvas_page_context()),
            },
        }

    def _invoke_plan(
        self,
        *,
        runnable,
        prompt: str,
        payload: dict[str, Any],
        fallback_message: str,
        fallback_course: ResolvedCourse | None,
        user_request: str,
    ) -> DraftWorkflowPlan:
        try:
            response = runnable.invoke(
                [
                    ("system", prompt),
                    ("human", json.dumps(payload, ensure_ascii=False, indent=2)),
                ]
            )
            plan = self._coerce_model(response, DraftWorkflowPlan)
        except Exception:
            plan = None

        if plan is None:
            if fallback_course is not None:
                return DraftWorkflowPlan(
                    effective_user_request=user_request,
                    resolved_canvas_course_id=fallback_course.canvas_course_id,
                    needs_course_clarification=False,
                    course_clarification_message=None,
                    should_include_page_context=False,
                )
            return DraftWorkflowPlan(
                effective_user_request=user_request,
                resolved_canvas_course_id=None,
                needs_course_clarification=True,
                course_clarification_message=fallback_message,
                should_include_page_context=False,
            )

        if plan.needs_course_clarification:
            plan.course_clarification_message = fallback_message
            plan.resolved_canvas_course_id = None
        elif not plan.effective_user_request.strip():
            plan.effective_user_request = user_request
        else:
            plan.effective_user_request = self._deanonymize_text(
                plan.effective_user_request
            )

        return plan

    def _generate_email_draft_decision(
        self,
        *,
        effective_user_request: str,
        recipient_hint: str | None,
        recent_thread_messages: list[dict[str, str]],
        resolved_course: ResolvedCourse,
        contact_info: dict,
        contacts: list[ContactCandidate],
        preselected_contact: ContactCandidate | None,
        include_page_context: bool,
    ) -> EmailDraftDecision:
        prior_context = self._exclude_current_user_message(
            recent_thread_messages,
            effective_user_request,
        )
        page_excerpt = self._get_page_excerpt(include_page_context)
        payload = {
            "effective_user_request": anonymize_for_llm(effective_user_request)
            or effective_user_request,
            "recipient_hint": anonymize_for_llm(recipient_hint) or recipient_hint,
            "recent_thread_messages": [
                {
                    "role": item["role"],
                    "content": anonymize_for_llm(item["content"]) or item["content"],
                }
                for item in prior_context[-5:]
                if item["content"] and not item["content"].isspace()
            ],
            "resolved_course": {
                "canvas_course_id": resolved_course.canvas_course_id,
                "course_name": resolved_course.course_name,
                "course_code": resolved_course.course_code,
            },
            "preselected_contact_id": (
                preselected_contact.contact_id if preselected_contact else None
            ),
            "stored_contact_guidance": {
                "preferred_contact_method": contact_info.get("preferredContactMethod"),
                "preferred_contact_notes": anonymize_for_llm(
                    contact_info.get("preferredContactNotes")
                )
                or contact_info.get("preferredContactNotes"),
            },
            "stored_contacts": [
                {
                    "contact_id": contact.contact_id,
                    "name": anonymize_for_llm(contact.name) or contact.name,
                    "email": anonymize_for_llm(contact.email) or contact.email,
                    "role": contact.role,
                }
                for contact in contacts
            ],
            "canvas_page": {
                "context_type": get_canvas_context_type(),
                "page_url": get_canvas_page_url(),
                "current_page_excerpt": anonymize_for_llm(page_excerpt) or page_excerpt,
            },
        }

        try:
            response = self.email_drafter.invoke(
                [
                    ("system", EMAIL_DRAFT_GENERATION_PROMPT),
                    ("human", json.dumps(payload, ensure_ascii=False, indent=2)),
                ]
            )
            decision = self._coerce_model(response, EmailDraftDecision)
        except Exception:
            decision = None

        if decision is None:
            return EmailDraftDecision(
                status="clarify_recipient",
                clarification_message=self._build_choose_recipient_response(contacts),
            )

        if decision.status == "clarify_recipient":
            decision.clarification_message = self._build_choose_recipient_response(
                contacts
            )
            decision.selected_contact_id = None
            decision.subject = None
            decision.body = None
        elif preselected_contact is not None:
            decision.selected_contact_id = preselected_contact.contact_id

        return decision

    def _generate_piazza_draft(
        self,
        *,
        effective_user_request: str,
        recent_thread_messages: list[dict[str, str]],
        resolved_course: ResolvedCourse,
        contact_info: dict | None,
        include_page_context: bool,
    ) -> PiazzaDraftResult:
        prior_context = self._exclude_current_user_message(
            recent_thread_messages,
            effective_user_request,
        )
        page_excerpt = self._get_page_excerpt(include_page_context)
        payload = {
            "effective_user_request": anonymize_for_llm(effective_user_request)
            or effective_user_request,
            "recent_thread_messages": [
                {
                    "role": item["role"],
                    "content": anonymize_for_llm(item["content"]) or item["content"],
                }
                for item in prior_context[-5:]
                if item["content"] and not item["content"].isspace()
            ],
            "resolved_course": {
                "canvas_course_id": resolved_course.canvas_course_id,
                "course_name": resolved_course.course_name,
                "course_code": resolved_course.course_code,
            },
            "course_guidance": {
                "preferred_contact_method": (
                    contact_info.get("preferredContactMethod") if contact_info else None
                ),
                "preferred_contact_notes": (
                    anonymize_for_llm(contact_info.get("preferredContactNotes"))
                    or contact_info.get("preferredContactNotes")
                )
                if contact_info
                else None,
            },
            "canvas_page": {
                "context_type": get_canvas_context_type(),
                "page_url": get_canvas_page_url(),
                "current_page_excerpt": anonymize_for_llm(page_excerpt) or page_excerpt,
            },
        }

        try:
            response = self.piazza_drafter.invoke(
                [
                    ("system", PIAZZA_DRAFT_GENERATION_PROMPT),
                    ("human", json.dumps(payload, ensure_ascii=False, indent=2)),
                ]
            )
            draft_result = self._coerce_model(response, PiazzaDraftResult)
        except Exception:
            draft_result = None

        if draft_result is None:
            return PiazzaDraftResult(
                title="Question about the course",
                body="Could someone clarify this question?",
            )

        return draft_result

    def _get_page_excerpt(self, include_page_context: bool) -> str | None:
        page_context = get_canvas_page_context()
        if not include_page_context or not page_context:
            return None
        return page_context[:PAGE_CONTEXT_MAX_CHARS]

    def _exclude_current_user_message(
        self,
        recent_thread_messages: list[dict[str, str]],
        current_message: str,
    ) -> list[dict[str, str]]:
        recent_context = list(recent_thread_messages)
        if (
            recent_context
            and recent_context[-1]["role"] == "user"
            and recent_context[-1]["content"] == current_message
        ):
            return recent_context[:-1]
        return recent_context

    def _load_available_courses(self) -> list[dict]:
        courses = self._fetch_available_courses()
        return courses if courses else self._fetch_available_courses(force_sync=True)

    def _resolve_current_page_course(
        self,
        courses: list[dict],
        canvas_course_id: int | None,
        *,
        require_piazza_refresh: bool = False,
    ) -> ResolvedCourse | None:
        if canvas_course_id is None:
            return None

        matched_course = self._find_course_by_canvas_id(courses, canvas_course_id)
        if matched_course is None or (
            require_piazza_refresh and self._course_requires_piazza_refresh(matched_course)
        ):
            refreshed_courses = self._fetch_available_courses(force_sync=True)
            if refreshed_courses:
                courses[:] = refreshed_courses
                matched_course = self._find_course_by_canvas_id(
                    refreshed_courses,
                    canvas_course_id,
                )

        return self._course_from_payload(matched_course)

    def _resolve_planned_course(
        self,
        courses: list[dict],
        resolved_canvas_course_id: int | None,
        *,
        require_piazza_refresh: bool = False,
    ) -> ResolvedCourse | None:
        matched_course = self._find_course_by_canvas_id(courses, resolved_canvas_course_id)
        if matched_course is None or (
            require_piazza_refresh and self._course_requires_piazza_refresh(matched_course)
        ):
            refreshed_courses = self._fetch_available_courses(force_sync=True)
            if refreshed_courses:
                courses[:] = refreshed_courses
                matched_course = self._find_course_by_canvas_id(
                    refreshed_courses,
                    resolved_canvas_course_id,
                )

        return self._course_from_payload(matched_course)

    def _get_recent_thread_messages(self) -> list[dict[str, str]]:
        thread_id = get_thread_id()
        if not thread_id:
            return []

        try:
            session_id = int(thread_id)
        except (TypeError, ValueError):
            return []

        db = SessionLocal()
        try:
            recent_messages = (
                db.query(ChatMessage)
                .filter(ChatMessage.session_id == session_id)
                .order_by(ChatMessage.id.desc())
                .limit(6)
                .all()
            )
            return [
                {
                    "role": message.role_type,
                    "content": self._normalize_recent_message_content(
                        message.role_type,
                        message.content,
                    ),
                }
                for message in reversed(recent_messages)
                if message.content and not message.content.isspace()
            ]
        finally:
            db.close()

    def _normalize_recent_message_content(self, role: str, content: str) -> str:
        if role != "assistant":
            return content

        display_content, _assistant_payload = parse_stored_assistant_message(content)
        return display_content or content

    def _fetch_course_contact_info(self, canvas_course_id: int) -> dict | None:
        try:
            with httpx.Client(timeout=10.0) as client:
                response = client.get(
                    f"{SPRING_BOOT_URL}/api/courses/canvas/{canvas_course_id}/contact-info",
                    headers=build_backend_headers(),
                )
                response.raise_for_status()
                return response.json()
        except Exception:
            return None

    def _fetch_available_courses(self, force_sync: bool = False) -> list[dict]:
        try:
            with httpx.Client(timeout=30.0 if force_sync else 10.0) as client:
                if force_sync:
                    response = client.post(
                        f"{SPRING_BOOT_URL}/api/courses/sync",
                        headers=build_backend_headers(),
                    )
                    response.raise_for_status()
                    payload = response.json()
                else:
                    response = client.get(
                        f"{SPRING_BOOT_URL}/api/courses",
                        headers=build_backend_headers(),
                    )
                    response.raise_for_status()
                    payload = response.json()

                return payload if isinstance(payload, list) else []
        except Exception:
            return []

    def _find_course_by_canvas_id(
        self,
        courses: list[dict],
        canvas_course_id: int | None,
    ) -> dict | None:
        if canvas_course_id is None:
            return None

        return next(
            (
                course
                for course in courses
                if course.get("canvasCourseId") == canvas_course_id
            ),
            None,
        )

    def _course_from_payload(self, payload: dict | None) -> ResolvedCourse | None:
        if not payload:
            return None

        canvas_course_id = payload.get("canvasCourseId")
        if not isinstance(canvas_course_id, int):
            return None

        return ResolvedCourse(
            canvas_course_id=canvas_course_id,
            course_name=str(payload.get("name") or f"Canvas course {canvas_course_id}"),
            course_code=payload.get("courseCode"),
            piazza_enabled=payload.get("piazzaEnabled"),
            piazza_canvas_url=(payload.get("piazzaCanvasUrl") or None),
        )

    def _course_requires_piazza_refresh(self, course: dict) -> bool:
        return (
            course.get("piazzaEnabled") is None
            and not (course.get("piazzaCanvasUrl") or "").strip()
        )

    def _build_choose_piazza_course_response(
        self,
        message: str,
        courses: list[dict] | None = None,
    ) -> str:
        available_courses = courses if courses is not None else self._load_available_courses()
        prefers_korean = self._message_prefers_korean(message)
        course_lines = []
        for course in available_courses[:8]:
            course_name = course.get("name") or f"Canvas course {course.get('canvasCourseId')}"
            course_code = course.get("courseCode")
            if course_code and course_code not in course_name:
                course_name = f"{course_name} ({course_code})"
            course_lines.append(f"- {course_name}")

        if prefers_korean:
            if not course_lines:
                return (
                    "무슨 코스 Piazza에 올릴까요?\n\n"
                    "아직 동기화된 Canvas 코스를 불러오지 못했습니다."
                )
            return "무슨 코스 Piazza에 올릴까요?\n\n" + "\n".join(course_lines)

        if not course_lines:
            return (
                "Which course should I post this Piazza draft to?\n\n"
                "I could not load your synced Canvas courses yet."
            )

        return "Which course should I post this Piazza draft to?\n\n" + "\n".join(
            course_lines
        )

    def _build_choose_email_course_response(
        self,
        message: str,
        courses: list[dict] | None = None,
    ) -> str:
        available_courses = courses if courses is not None else self._load_available_courses()
        prefers_korean = self._message_prefers_korean(message)
        course_lines = []
        for course in available_courses[:8]:
            course_name = course.get("name") or f"Canvas course {course.get('canvasCourseId')}"
            course_code = course.get("courseCode")
            if course_code and course_code not in course_name:
                course_name = f"{course_name} ({course_code})"
            course_lines.append(f"- {course_name}")

        if prefers_korean:
            if not course_lines:
                return (
                    "어느 과목의 이메일을 작성할까요?\n\n"
                    "아직 동기화된 Canvas 과목을 불러오지 못했습니다."
                )
            return "어느 과목의 이메일을 작성할까요?\n\n" + "\n".join(course_lines)

        if not course_lines:
            return (
                "Which course should I draft this email for?\n\n"
                "I could not load your synced Canvas courses yet."
            )

        return "Which course should I draft this email for?\n\n" + "\n".join(
            course_lines
        )

    def _build_piazza_not_available_response(
        self,
        course: ResolvedCourse,
        message: str,
    ) -> str:
        if self._message_prefers_korean(message):
            return f"{course.course_name} 코스는 Piazza가 등록되지 않은 코스입니다."

        return f"{course.course_name} does not have Piazza registered in Canvas."

    def _message_prefers_korean(self, message: str) -> bool:
        return bool(re.search(r"[\uac00-\ud7a3]", message or ""))

    def _build_contact_candidates(self, contact_info: dict) -> list[ContactCandidate]:
        contacts: list[ContactCandidate] = []
        contact_index = 1

        for role_key, role_label in (("instructors", "instructor"), ("tas", "ta")):
            for contact in contact_info.get(role_key) or []:
                if not contact:
                    continue

                contacts.append(
                    ContactCandidate(
                        contact_id=f"contact_{contact_index}",
                        name=contact.get("name"),
                        email=contact.get("email"),
                        role=role_label,
                    )
                )
                contact_index += 1

        return contacts

    def _match_english_recipient(
        self,
        *,
        effective_user_request: str,
        recipient_hint: str | None,
        contacts: list[ContactCandidate],
    ) -> RecipientMatchResult:
        if not contacts:
            return RecipientMatchResult(selected_contact=None, candidate_contacts=[])

        if len(contacts) == 1:
            return RecipientMatchResult(
                selected_contact=contacts[0],
                candidate_contacts=[contacts[0]],
            )

        combined_text = " ".join(
            part.strip()
            for part in (recipient_hint, effective_user_request)
            if part and part.strip()
        )
        normalized_text = self._normalize_english_recipient_text(combined_text)
        role_hint = self._extract_role_hint(normalized_text)
        name_query = self._strip_role_words(normalized_text)
        query_tokens = set(name_query.split())

        scoped_contacts = contacts
        if role_hint is not None:
            role_filtered = [contact for contact in contacts if contact.role == role_hint]
            if role_filtered:
                scoped_contacts = role_filtered
                if len(role_filtered) == 1 and not query_tokens:
                    return RecipientMatchResult(
                        selected_contact=role_filtered[0],
                        candidate_contacts=role_filtered,
                    )

        if not query_tokens:
            return RecipientMatchResult(
                selected_contact=None,
                candidate_contacts=scoped_contacts,
            )

        full_name_match = self._find_unique_contact_match(
            scoped_contacts,
            lambda contact: self._contact_full_name_matches(contact, name_query),
        )
        if full_name_match is not None:
            return RecipientMatchResult(
                selected_contact=full_name_match,
                candidate_contacts=[full_name_match],
            )

        email_match = self._find_unique_contact_match(
            scoped_contacts,
            lambda contact: self._contact_email_matches(contact, name_query, query_tokens),
        )
        if email_match is not None:
            return RecipientMatchResult(
                selected_contact=email_match,
                candidate_contacts=[email_match],
            )

        family_name_match = self._find_unique_contact_match(
            scoped_contacts,
            lambda contact: self._contact_family_name_matches(contact, query_tokens),
        )
        if family_name_match is not None:
            return RecipientMatchResult(
                selected_contact=family_name_match,
                candidate_contacts=[family_name_match],
            )

        given_name_match = self._find_unique_contact_match(
            scoped_contacts,
            lambda contact: self._contact_given_name_matches(contact, query_tokens),
        )
        if given_name_match is not None:
            return RecipientMatchResult(
                selected_contact=given_name_match,
                candidate_contacts=[given_name_match],
            )

        return RecipientMatchResult(
            selected_contact=None,
            candidate_contacts=scoped_contacts,
        )

    def _find_unique_contact_match(
        self,
        contacts: list[ContactCandidate],
        predicate,
    ) -> ContactCandidate | None:
        matched_contacts = [contact for contact in contacts if predicate(contact)]
        if len(matched_contacts) == 1:
            return matched_contacts[0]
        return None

    def _normalize_english_recipient_text(self, text: str | None) -> str:
        if not text:
            return ""

        lowered = text.lower()
        without_parenthetical = re.sub(r"\([^)]*\)", " ", lowered)
        normalized = re.sub(r"[^a-z0-9@._-]+", " ", without_parenthetical)
        return re.sub(r"\s+", " ", normalized).strip()

    def _extract_role_hint(self, normalized_text: str) -> str | None:
        if not normalized_text:
            return None

        if re.search(r"\b(ta|tas|teaching assistant|teaching assistants)\b", normalized_text):
            return "ta"

        if re.search(
            r"\b(prof|professor|professors|instructor|instructors|lecturer|lecturers|dr|doctor)\b",
            normalized_text,
        ):
            return "instructor"

        return None

    def _strip_role_words(self, normalized_text: str) -> str:
        if not normalized_text:
            return ""

        stripped = re.sub(
            r"\b(prof|professor|professors|instructor|instructors|lecturer|lecturers|dr|doctor|ta|tas|teaching assistant|teaching assistants)\b",
            " ",
            normalized_text,
        )
        return re.sub(r"\s+", " ", stripped).strip()

    def _contact_full_name_matches(
        self,
        contact: ContactCandidate,
        normalized_query: str,
    ) -> bool:
        full_name = self._normalize_english_recipient_text(contact.name)
        if not full_name:
            return False
        return self._contains_whole_phrase(normalized_query, full_name)

    def _contact_email_matches(
        self,
        contact: ContactCandidate,
        normalized_query: str,
        query_tokens: set[str],
    ) -> bool:
        if not contact.email:
            return False

        normalized_email = self._normalize_english_recipient_text(contact.email)
        if normalized_email and self._contains_whole_phrase(normalized_query, normalized_email):
            return True

        local_part = normalized_email.split("@", 1)[0] if "@" in normalized_email else normalized_email
        local_tokens = {token for token in re.split(r"[._-]+", local_part) if token}
        if not local_tokens:
            return False

        return local_tokens.issubset(query_tokens)

    def _contact_family_name_matches(
        self,
        contact: ContactCandidate,
        query_tokens: set[str],
    ) -> bool:
        family_name = self._normalize_english_recipient_text(
            self._extract_contact_family_name(contact)
        )
        return bool(family_name and family_name in query_tokens)

    def _contact_given_name_matches(
        self,
        contact: ContactCandidate,
        query_tokens: set[str],
    ) -> bool:
        given_name = self._extract_contact_given_name(contact)
        normalized_given_name = self._normalize_english_recipient_text(given_name)
        return bool(normalized_given_name and normalized_given_name in query_tokens)

    def _contains_whole_phrase(self, haystack: str, phrase: str) -> bool:
        if not haystack or not phrase:
            return False

        pattern = rf"(?<![a-z0-9]){re.escape(phrase)}(?![a-z0-9])"
        return bool(re.search(pattern, haystack))

    def _build_choose_recipient_response(
        self,
        contacts: list[ContactCandidate],
    ) -> str:
        contact_lines = [
            f"- {contact.name or 'Unknown'} ({contact.email or 'email not found'})"
            for contact in contacts
        ]
        return (
            "Which stored contact should I draft this email to?\n\n"
            + "\n".join(contact_lines)
            + "\n\nReply with one of those names and I'll draft it right away."
        )

    def _build_missing_email_response(
        self,
        contact: ContactCandidate,
    ) -> str:
        return (
            f"I found {self._resolve_contact_display_name(contact) or 'that contact'}, but I do not have a stored email "
            "address for them yet. Tell me the email address directly or sync the course "
            "contacts again."
        )

    def _normalize_email_body(
        self,
        body: str,
        contact: ContactCandidate,
    ) -> str:
        cleaned_body = (body or "").strip()
        if not cleaned_body:
            return ""

        greeting = self._build_contact_greeting(contact)
        if not greeting:
            return cleaned_body

        lines = cleaned_body.splitlines()
        greeting_pattern = re.compile(r"^(dear|hello|hi)\b", re.IGNORECASE)
        for index, line in enumerate(lines):
            if not line.strip():
                continue

            if greeting_pattern.match(line.strip()):
                lines[index] = greeting
            else:
                lines.insert(index, greeting)
            break
        else:
            lines.insert(0, greeting)

        return "\n".join(lines).strip()

    def _build_contact_greeting(self, contact: ContactCandidate) -> str | None:
        if contact.role == "instructor":
            family_name = self._extract_contact_family_name(contact)
            if family_name:
                return f"Dear Professor {family_name},"
            return "Dear Professor,"

        cleaned_name = self._resolve_contact_display_name(contact)
        if cleaned_name:
            return f"Dear {cleaned_name},"
        return None

    def _extract_contact_family_name(self, contact: ContactCandidate | str | None) -> str | None:
        if isinstance(contact, ContactCandidate):
            cleaned_name = self._resolve_contact_display_name(contact)
        else:
            cleaned_name = self._clean_contact_name(contact)
        if not cleaned_name:
            return None

        parts = cleaned_name.split()
        if len(parts) < 2:
            return None

        return parts[-1]

    def _extract_contact_given_name(self, contact: ContactCandidate | str | None) -> str | None:
        if isinstance(contact, ContactCandidate):
            cleaned_name = self._resolve_contact_display_name(contact)
        else:
            cleaned_name = self._clean_contact_name(contact)
        if not cleaned_name:
            return None

        parts = cleaned_name.split()
        if not parts:
            return None

        return parts[0]

    def _clean_contact_name(self, name: str | None) -> str | None:
        if not name:
            return None

        without_parenthetical = re.sub(r"\([^)]*\)", " ", name)
        normalized = re.sub(r"\s+", " ", without_parenthetical).strip()
        return normalized or None

    def _resolve_contact_display_name(self, contact: ContactCandidate) -> str | None:
        cleaned_name = self._clean_contact_name(contact.name)
        if cleaned_name:
            return cleaned_name

        return self._name_from_email(contact.email)

    def _name_from_email(self, email: str | None) -> str | None:
        if not email or "@" not in email:
            return None

        local_part = email.split("@", 1)[0].strip().lower()
        if not local_part:
            return None

        pieces = [piece for piece in re.split(r"[._-]+", local_part) if piece]
        if not pieces:
            return None

        if any(re.search(r"\d", piece) for piece in pieces):
            return None

        normalized_pieces = [piece.capitalize() for piece in pieces[:4]]
        candidate = " ".join(normalized_pieces).strip()
        return candidate or None

    def _coerce_model(self, response: Any, model_class: type[BaseModel]):
        if isinstance(response, model_class):
            return response

        if isinstance(response, dict):
            return model_class.model_validate(response)

        if hasattr(response, "content"):
            content = response.content
            if isinstance(content, model_class):
                return content
            if isinstance(content, dict):
                return model_class.model_validate(content)
            if isinstance(content, str):
                return model_class.model_validate_json(content)

        return model_class.model_validate(response)

    def _deanonymize_text(self, value: str | None) -> str:
        if not value:
            return ""
        return deanonymize_from_llm(value) or value

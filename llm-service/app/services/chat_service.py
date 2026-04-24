import json
import os
import re
import unicodedata
from dataclasses import dataclass

import httpx
from langchain_openai import ChatOpenAI
from sqlalchemy.orm import Session

from app.core.config import settings
from app.llm.model import get_chat_agent
from app.llm.phi_middleware import (
    anonymize_for_llm,
    deanonymize_from_llm,
    phi_session,
)
from app.models import ChatMessage, ChatSession
from app.prompts.email_prompt import (
    EMAIL_DRAFT_GENERATION_PROMPT,
    EMAIL_INTENT_CLASSIFICATION_PROMPT,
    EMAIL_RECIPIENT_SELECTION_PROMPT,
)
from app.prompts.piazza_prompt import PIAZZA_DRAFT_GENERATION_PROMPT
from app.request_context import request_context
from app.services.page_context_policy import (
    should_include_page_context_for_specialized_draft,
)

SPRING_BOOT_URL = os.getenv("SPRING_BOOT_URL", "http://localhost:8080")
PAGE_CONTEXT_MAX_CHARS = 4000
PIAZZA_DRAFT_PATTERN = re.compile(
    r"PIAZZA_DRAFT\s*Title:\s*(.+?)\s*Body:\s*([\s\S]*?)\s*END_PIAZZA_DRAFT",
    re.IGNORECASE,
)
UI_EFFECT_TOOL_PREFIXES = (
    ("Created todo successfully:", ("todo", "reminder")),
    ("Updated todo successfully:", ("todo", "reminder")),
    ("Marked todo complete:", ("todo", "reminder")),
    ("Marked todo incomplete:", ("todo", "reminder")),
    ("Deleted todo ", ("todo", "reminder")),
    ("Updated reminder rule successfully:", ("reminder",)),
    ("Dismissed reminder successfully:", ("reminder",)),
)
TASK_MANAGEMENT_MARKERS = (
    "todo",
    "to do",
    "task",
    "tasks",
    "reminder",
    "reminders",
)
TASK_MANAGEMENT_KOREAN_MARKERS = (
    "할일",
    "할 일",
    "리마인더",
    "알림",
)


@dataclass
class ContactCandidate:
    contact_id: str
    name: str | None
    email: str | None
    role: str


@dataclass
class RecipientSelection:
    selected_contact_id: str | None = None
    needs_clarification: bool = False


@dataclass
class DraftResolution:
    direct_response: str | None = None


@dataclass
class ResolvedCourse:
    canvas_course_id: int
    course_name: str
    course_code: str | None = None
    piazza_enabled: bool | None = None
    piazza_canvas_url: str | None = None


class ChatService:
    def __init__(self):
        self.agent = get_chat_agent()
        self.email_intent_classifier = ChatOpenAI(
            model=settings.model_name,
            temperature=0,
        )
        self.email_recipient_router = ChatOpenAI(
            model=settings.model_name,
            temperature=0,
        )
        self.email_drafter = ChatOpenAI(
            model=settings.model_name,
            temperature=0.3,
        )
        self.piazza_drafter = ChatOpenAI(
            model=settings.model_name,
            temperature=0.3,
        )

    def send_message(
        self,
        db: Session,
        thread_id: str | None,
        user_id: int,
        course_id: int | None,
        canvas_course_id: int | None,
        message: str,
        context_type: str | None,
        page_url: str | None,
        title: str | None,
        page_context: str | None = None,
        canvas_token: str | None = None,
    ):
        """
        Process a chat message and persist the conversation to the database.

        Args:
            db: SQLAlchemy database session
            thread_id: Existing conversation ID (None = new conversation)
            user_id: User ID from Spring authentication
            course_id: Local course database ID for session persistence
            canvas_course_id: Canvas course ID for tool usage and prompt context
            message: User's message content
            context_type: Canvas page type
            page_url: Canvas page URL
            title: Session title (for new conversations)

        Returns:
            dict: {threadId, answer, citations}
        """
        thread_id = self._normalize_thread_id(thread_id)

        if thread_id:
            session = db.query(ChatSession).filter(ChatSession.id == int(thread_id)).first()
            if not session:
                raise ValueError(f"Chat session {thread_id} not found")
        else:
            session = ChatSession(
                user_id=user_id,
                course_id=course_id,
                title=title or "Canvas AI Chat",
                canvas_page_url=page_url,
                canvas_context_type=context_type,
            )
            db.add(session)
            db.commit()
            db.refresh(session)
            thread_id = str(session.id)

        user_message = ChatMessage(
            session_id=session.id,
            role_type="user",
            content=message,
        )
        db.add(user_message)
        db.commit()

        citations = self._build_citations(thread_id, context_type, page_url, canvas_course_id)

        ui_effects: list[dict[str, str]] = []

        with phi_session(), request_context(
            canvas_token,
            context_type=context_type,
            page_url=page_url,
            page_context=page_context,
            canvas_course_id=canvas_course_id,
        ):
            recent_thread_messages = self._get_recent_thread_messages(db, session.id)
            piazza_resolution = self._resolve_piazza_draft_request(
                canvas_course_id=canvas_course_id,
                message=message,
                recent_thread_messages=recent_thread_messages,
                context_type=context_type,
                page_url=page_url,
                page_context=page_context,
            )

            if piazza_resolution.direct_response is not None:
                answer = (
                    deanonymize_from_llm(piazza_resolution.direct_response)
                    or piazza_resolution.direct_response
                )
            else:
                draft_resolution = self._resolve_email_draft_request(
                    canvas_course_id=canvas_course_id,
                    message=message,
                    recent_thread_messages=recent_thread_messages,
                    context_type=context_type,
                    page_url=page_url,
                    page_context=page_context,
                )

                if draft_resolution.direct_response is not None:
                    answer = (
                        deanonymize_from_llm(draft_resolution.direct_response)
                        or draft_resolution.direct_response
                    )
                else:
                    anonymized_message = anonymize_for_llm(message) or message
                    full_message = self._build_agent_message(
                        anonymized_message=anonymized_message,
                        context_type=context_type,
                        page_url=page_url,
                        canvas_course_id=canvas_course_id,
                    )

                    config = {"configurable": {"thread_id": thread_id}}
                    result = self.agent.invoke(
                        {"messages": [{"role": "user", "content": full_message}]},
                        config=config,
                    )

                    messages = result["messages"]
                    ui_effects = self._build_ui_effects(messages)
                    raw_answer = (
                        self._extract_text_content(messages[-1].content)
                        if messages
                        else "No response generated."
                    )
                    answer = deanonymize_from_llm(raw_answer) or raw_answer

        assistant_message = ChatMessage(
            session_id=session.id,
            role_type="assistant",
            content=answer,
            citations_json=json.dumps(citations) if citations else None,
        )
        db.add(assistant_message)
        db.commit()

        return {
            "threadId": thread_id,
            "answer": answer,
            "citations": citations,
            "uiEffects": ui_effects,
        }

    def _build_ui_effects(self, messages) -> list[dict[str, str]]:
        targets: set[str] = set()

        for message in messages or []:
            if message.__class__.__name__ != "ToolMessage":
                continue

            content = self._extract_text_content(getattr(message, "content", ""))
            normalized_content = content.strip()
            if not normalized_content:
                continue

            for prefix, effect_targets in UI_EFFECT_TOOL_PREFIXES:
                if normalized_content.startswith(prefix):
                    targets.update(effect_targets)

        return [
            {
                "target": target,
                "action": "refresh",
            }
            for target in sorted(targets)
        ]

    def _normalize_thread_id(self, thread_id: str | None) -> str | None:
        if thread_id is None:
            return None

        normalized = thread_id.strip()
        if not normalized or normalized.lower() in {"null", "undefined"}:
            return None

        return normalized

    def _resolve_email_draft_request(
        self,
        canvas_course_id: int | None,
        message: str,
        recent_thread_messages: list[dict[str, str]],
        context_type: str | None,
        page_url: str | None,
        page_context: str | None,
    ) -> DraftResolution:
        if self._is_task_management_request(message):
            return DraftResolution()

        if self._is_piazza_draft_request(message):
            return DraftResolution()

        course_clarification_turn = self._is_email_course_clarification_turn(
            recent_thread_messages
        )
        if course_clarification_turn and not self._looks_like_email_course_selection_reply(
            canvas_course_id,
            message,
        ):
            course_clarification_turn = False

        effective_request = message
        email_recent_thread_messages = list(recent_thread_messages)
        if course_clarification_turn:
            prior_request = self._find_recent_email_request(
                recent_thread_messages, message
            )
            if not prior_request:
                return DraftResolution()
            effective_request = f"{prior_request}\n\nCourse selection: {message}"
            if (
                email_recent_thread_messages
                and email_recent_thread_messages[-1]["role"] == "user"
                and email_recent_thread_messages[-1]["content"] == message
            ):
                email_recent_thread_messages = email_recent_thread_messages[:-1]

        clarification_turn = self._is_recipient_clarification_turn(recent_thread_messages)
        if not clarification_turn and not course_clarification_turn and not self._is_email_draft_request(
            message=message,
            recent_thread_messages=recent_thread_messages,
        ):
            return DraftResolution()

        resolved_email_course = self._resolve_email_course(
            canvas_course_id=canvas_course_id,
            message=message,
            recent_thread_messages=recent_thread_messages,
        )
        if resolved_email_course is None:
            return DraftResolution(
                direct_response=self._build_choose_email_course_response(message)
            )

        contact_info = self._fetch_course_contact_info(
            resolved_email_course.canvas_course_id
        )
        if not contact_info:
            return DraftResolution(
                direct_response=(
                    f"I couldn't load the stored contact info for "
                    f"{resolved_email_course.course_name}."
                )
            )

        contacts = self._build_contact_candidates(contact_info)
        if not contacts:
            return DraftResolution(
                direct_response=(
                    f"I couldn't find any stored instructor or TA contacts for "
                    f"{resolved_email_course.course_name} yet."
                )
            )

        decision = self._select_email_recipient(
            message=effective_request,
            recent_thread_messages=email_recent_thread_messages,
            contacts=contacts,
            clarification_turn=clarification_turn,
        )
        if decision is None:
            if len(contacts) == 1:
                decision = RecipientSelection(selected_contact_id=contacts[0].contact_id)
            else:
                return DraftResolution(
                    direct_response=self._build_choose_recipient_response(contacts)
                )

        if decision.needs_clarification or not decision.selected_contact_id:
            return DraftResolution(
                direct_response=self._build_choose_recipient_response(contacts)
            )

        selected_contact = next(
            (
                contact
                for contact in contacts
                if contact.contact_id == decision.selected_contact_id
            ),
            None,
        )
        if selected_contact is None:
            return DraftResolution(
                direct_response=self._build_choose_recipient_response(contacts)
            )

        if not selected_contact.email:
            return DraftResolution(
                direct_response=self._build_missing_email_response(selected_contact)
            )

        draft = self._generate_email_draft(
            message=effective_request,
            recent_thread_messages=email_recent_thread_messages,
            contact_info=contact_info,
            contact=selected_contact,
            context_type=context_type,
            page_url=page_url,
            page_context=page_context,
        )
        return DraftResolution(direct_response=draft)

    def _fetch_course_contact_info(self, canvas_course_id: int) -> dict | None:
        try:
            with httpx.Client(timeout=10.0) as client:
                response = client.get(
                    f"{SPRING_BOOT_URL}/api/courses/canvas/{canvas_course_id}/contact-info",
                    headers=self._build_backend_headers(),
                )
                response.raise_for_status()
                return response.json()
        except Exception:
            return None

    def _resolve_email_course(
        self,
        canvas_course_id: int | None,
        message: str,
        recent_thread_messages: list[dict[str, str]],
    ) -> ResolvedCourse | None:
        if canvas_course_id is not None:
            courses = self._fetch_available_courses()
            matched_course = self._find_course_by_canvas_id(courses, canvas_course_id)
            if matched_course is None:
                refreshed_courses = self._fetch_available_courses(force_sync=True)
                matched_course = self._find_course_by_canvas_id(
                    refreshed_courses, canvas_course_id
                )
            if matched_course is not None:
                return self._course_from_payload(matched_course)

        recent_context = list(recent_thread_messages)
        if (
            recent_context
            and recent_context[-1]["role"] == "user"
            and recent_context[-1]["content"] == message
        ):
            recent_context = recent_context[:-1]

        candidate_hints = [message]
        candidate_hints.extend(
            item["content"]
            for item in reversed(recent_context)
            if item.get("content")
        )

        courses = self._fetch_available_courses()
        for hint in candidate_hints:
            matched_course = self._match_course_from_message(hint, courses)
            if matched_course is not None:
                return self._course_from_payload(matched_course)

        refreshed_courses = self._fetch_available_courses(force_sync=True)
        for hint in candidate_hints:
            matched_course = self._match_course_from_message(hint, refreshed_courses)
            if matched_course is not None:
                return self._course_from_payload(matched_course)

        return None

    def _resolve_piazza_draft_request(
        self,
        canvas_course_id: int | None,
        message: str,
        recent_thread_messages: list[dict[str, str]],
        context_type: str | None,
        page_url: str | None,
        page_context: str | None,
    ) -> DraftResolution:
        clarification_turn = self._is_piazza_course_clarification_turn(
            recent_thread_messages
        )
        if not clarification_turn and not self._is_piazza_draft_request(message):
            return DraftResolution()

        effective_request = message
        draft_recent_thread_messages = list(recent_thread_messages)
        if clarification_turn:
            prior_request = self._find_recent_piazza_request(
                recent_thread_messages, message
            )
            if not prior_request:
                return DraftResolution()
            effective_request = prior_request
            if (
                draft_recent_thread_messages
                and draft_recent_thread_messages[-1]["role"] == "user"
                and draft_recent_thread_messages[-1]["content"] == message
            ):
                draft_recent_thread_messages = draft_recent_thread_messages[:-1]

        resolved_course = self._resolve_piazza_course(message)
        if resolved_course is None:
            return DraftResolution(
                direct_response=self._build_choose_piazza_course_response(
                    self._fetch_available_courses(),
                    message,
                )
            )

        if resolved_course.piazza_enabled is False or (
            resolved_course.piazza_enabled is None
            and not resolved_course.piazza_canvas_url
        ):
            return DraftResolution(
                direct_response=self._build_piazza_not_available_response(
                    resolved_course,
                    message,
                )
            )

        contact_info = (
            self._fetch_course_contact_info(resolved_course.canvas_course_id)
            if resolved_course.canvas_course_id is not None
            else None
        )
        draft = self._generate_piazza_draft(
            message=effective_request,
            recent_thread_messages=draft_recent_thread_messages,
            context_type=context_type,
            page_url=page_url,
            page_context=page_context,
            contact_info=contact_info,
        )
        return DraftResolution(
            direct_response=self._attach_piazza_course_metadata(draft, resolved_course)
        )

    def _fetch_available_courses(self, force_sync: bool = False) -> list[dict]:
        try:
            with httpx.Client(timeout=30.0 if force_sync else 10.0) as client:
                if force_sync:
                    response = client.post(
                        f"{SPRING_BOOT_URL}/api/courses/sync",
                        headers=self._build_backend_headers(),
                    )
                    response.raise_for_status()
                    payload = response.json()
                else:
                    response = client.get(
                        f"{SPRING_BOOT_URL}/api/courses",
                        headers=self._build_backend_headers(),
                    )
                    response.raise_for_status()
                    payload = response.json()
                    if not payload:
                        return self._fetch_available_courses(force_sync=True)

                return payload if isinstance(payload, list) else []
        except Exception:
            return []

    def _resolve_piazza_course(self, course_hint: str) -> ResolvedCourse | None:
        courses = self._fetch_available_courses()
        matched_course = self._match_course_from_message(course_hint, courses)

        if matched_course is None:
            refreshed_courses = self._fetch_available_courses(force_sync=True)
            matched_course = self._match_course_from_message(
                course_hint, refreshed_courses
            )
        elif self._course_requires_piazza_refresh(matched_course):
            refreshed_courses = self._fetch_available_courses(force_sync=True)
            matched_course = self._find_course_by_canvas_id(
                refreshed_courses,
                matched_course.get("canvasCourseId"),
            ) or self._match_course_from_message(course_hint, refreshed_courses)

        return self._course_from_payload(matched_course)

    def _match_course_from_message(
        self,
        course_hint: str,
        courses: list[dict],
    ) -> dict | None:
        normalized_hint = self._normalize_match_text(course_hint)
        if not normalized_hint or not courses:
            return None

        compact_hint = normalized_hint.replace(" ", "")
        scored_courses: list[tuple[dict, int]] = []
        for course in courses:
            score = self._score_course_against_message(
                normalized_hint,
                compact_hint,
                course,
            )
            if score > 0:
                scored_courses.append((course, score))

        if not scored_courses:
            return None

        scored_courses.sort(key=lambda item: item[1], reverse=True)
        best_course, best_score = scored_courses[0]
        second_best_score = scored_courses[1][1] if len(scored_courses) > 1 else 0

        if best_score < 150 or best_score == second_best_score:
            return None

        return best_course

    def _score_course_against_message(
        self,
        normalized_hint: str,
        compact_hint: str,
        course: dict,
    ) -> int:
        hint_tokens = set(normalized_hint.split())
        best_score = 0

        for alias in self._build_course_aliases(course):
            normalized_alias = self._normalize_match_text(alias)
            if not normalized_alias:
                continue

            compact_alias = normalized_alias.replace(" ", "")
            has_digits = any(character.isdigit() for character in compact_alias)

            if self._contains_phrase(normalized_hint, normalized_alias):
                best_score = max(best_score, 320 if has_digits else 220)

            if compact_alias and has_digits and compact_alias in compact_hint:
                best_score = max(best_score, 280)

            alias_tokens = [
                token
                for token in normalized_alias.split()
                if len(token) >= 2 or token.isdigit()
            ]
            if alias_tokens and all(token in hint_tokens for token in alias_tokens):
                best_score = max(best_score, 170 if has_digits else 120)

        return best_score

    def _build_course_aliases(self, course: dict) -> set[str]:
        aliases: set[str] = set()

        for raw_value in (course.get("name"), course.get("courseCode")):
            normalized_value = self._normalize_match_text(raw_value)
            if not normalized_value:
                continue

            aliases.add(normalized_value)
            aliases.add(normalized_value.replace(" ", ""))
            aliases.update(self._extract_course_number_aliases(raw_value))

            tokens = normalized_value.split()
            letter_tokens = [token for token in tokens if token.isalpha()]
            digit_tokens = [token for token in tokens if token.isdigit()]
            if letter_tokens and digit_tokens:
                acronym = "".join(token[0] for token in letter_tokens if token)
                course_number = digit_tokens[0]
                if len(acronym) >= 2:
                    aliases.add(f"{acronym} {course_number}")
                    aliases.add(f"{acronym}{course_number}")

        return {alias for alias in aliases if alias}

    def _extract_course_number_aliases(self, raw_value: str | None) -> set[str]:
        normalized_source = self._normalize_course_alias_source(raw_value)
        if not normalized_source:
            return set()

        tokens = normalized_source.split()
        course_number_index = next(
            (
                index
                for index, token in enumerate(tokens)
                if token.isdigit() and len(token) >= 3
            ),
            None,
        )
        if course_number_index is None:
            return set()

        course_number = tokens[course_number_index].lstrip("0") or tokens[
            course_number_index
        ]
        department_candidates: list[str] = []

        if (
            course_number_index >= 2
            and tokens[course_number_index - 2].isalpha()
            and tokens[course_number_index - 1].isalpha()
        ):
            department_candidates.append(
                f"{tokens[course_number_index - 2]} {tokens[course_number_index - 1]}"
            )

        if course_number_index >= 1 and tokens[course_number_index - 1].isalpha():
            single_token_department = tokens[course_number_index - 1]
            if not department_candidates or len(single_token_department) >= 4:
                department_candidates.append(single_token_department)

        aliases: set[str] = set()
        for department in department_candidates:
            for department_alias in self._expand_department_aliases(department):
                aliases.add(f"{department_alias} {course_number}")
                aliases.add(f"{department_alias}{course_number}")

        return aliases

    def _normalize_course_alias_source(self, value: str | None) -> str:
        if not value:
            return ""

        normalized = unicodedata.normalize("NFKD", value)
        without_marks = "".join(
            character for character in normalized if not unicodedata.combining(character)
        )
        separated = re.sub(r"([a-zA-Z])(\d)", r"\1 \2", without_marks)
        separated = re.sub(r"(\d)([a-zA-Z])", r"\1 \2", separated)
        lowered = separated.casefold()
        collapsed = re.sub(r"[^a-z0-9]+", " ", lowered)
        return re.sub(r"\s+", " ", collapsed).strip()

    def _expand_department_aliases(self, department: str) -> set[str]:
        normalized_department = self._normalize_match_text(department)
        if not normalized_department:
            return set()

        aliases = {
            normalized_department,
            normalized_department.replace(" ", ""),
        }

        department_tokens = normalized_department.split()
        if len(department_tokens) >= 2:
            acronym = "".join(token[0] for token in department_tokens if token)
            if len(acronym) >= 2:
                aliases.add(acronym)

        compact_department = normalized_department.replace(" ", "")
        if compact_department in {"compsci", "computerscience", "computersciences"}:
            aliases.update(
                {
                    "cs",
                    "comp sci",
                    "compsci",
                    "computer science",
                    "computer sciences",
                }
            )
        elif normalized_department == "comp sci":
            aliases.update({"cs", "compsci", "computer science", "computer sciences"})

        return {alias for alias in aliases if alias}

    def _course_requires_piazza_refresh(self, course: dict) -> bool:
        return (
            course.get("piazzaEnabled") is None
            and not (course.get("piazzaCanvasUrl") or "").strip()
        )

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

    def _is_piazza_course_clarification_turn(
        self,
        recent_thread_messages: list[dict[str, str]],
    ) -> bool:
        if len(recent_thread_messages) < 2:
            return False

        previous_message = recent_thread_messages[-2]
        if previous_message["role"] != "assistant":
            return False

        previous_content = previous_message["content"] or ""
        normalized_previous = self._normalize_match_text(previous_content)
        if normalized_previous.startswith("which course should i post this piazza draft to"):
            return True

        return (
            "\uBB34\uC2A8 \uCF54\uC2A4 \uD53C\uC544\uC790\uC5D0 \uC62C\uB9B4\uAE4C\uC694"
            in previous_content
        )

    def _is_email_course_clarification_turn(
        self,
        recent_thread_messages: list[dict[str, str]],
    ) -> bool:
        if len(recent_thread_messages) < 2:
            return False

        previous_message = recent_thread_messages[-2]
        if previous_message["role"] != "assistant":
            return False

        previous_content = previous_message["content"] or ""
        return previous_content.startswith(
            "Which course should I draft this email for?"
        ) or (
            "\uc5b4\ub290 \uacfc\ubaa9\uc758" in previous_content
            and "\uc774\uba54\uc77c" in previous_content
        )

    def _looks_like_email_course_selection_reply(
        self,
        canvas_course_id: int | None,
        message: str,
    ) -> bool:
        if self._is_task_management_request(message):
            return False

        raw_message = (message or "").strip()
        if not raw_message:
            return False

        normalized_message = self._normalize_match_text(raw_message)
        if canvas_course_id is not None and normalized_message in {
            "this course",
            "current course",
            "this class",
            "current class",
        }:
            return True

        if canvas_course_id is not None and any(
            marker in raw_message.casefold()
            for marker in (
                "이 과목",
                "현재 과목",
                "이 수업",
                "현재 수업",
            )
        ):
            return True

        courses = self._fetch_available_courses()
        if self._match_course_from_message(raw_message, courses) is not None:
            return True

        refreshed_courses = self._fetch_available_courses(force_sync=True)
        return self._match_course_from_message(raw_message, refreshed_courses) is not None

    def _is_task_management_request(self, message: str) -> bool:
        normalized_message = self._normalize_match_text(message)
        raw_message = (message or "").casefold()

        if any(marker in normalized_message for marker in TASK_MANAGEMENT_MARKERS):
            return True

        return any(marker in raw_message for marker in TASK_MANAGEMENT_KOREAN_MARKERS)

    def _find_recent_piazza_request(
        self,
        recent_thread_messages: list[dict[str, str]],
        current_message: str,
    ) -> str | None:
        recent_context = list(recent_thread_messages)
        if (
            recent_context
            and recent_context[-1]["role"] == "user"
            and recent_context[-1]["content"] == current_message
        ):
            recent_context = recent_context[:-1]

        for item in reversed(recent_context):
            if item["role"] == "user" and self._is_piazza_draft_request(
                item["content"]
            ):
                return item["content"]

        return None

    def _find_recent_email_request(
        self,
        recent_thread_messages: list[dict[str, str]],
        current_message: str,
    ) -> str | None:
        recent_context = list(recent_thread_messages)
        if (
            recent_context
            and recent_context[-1]["role"] == "user"
            and recent_context[-1]["content"] == current_message
        ):
            recent_context = recent_context[:-1]

        for item in reversed(recent_context):
            if item["role"] != "user":
                continue

            content = item["content"] or ""
            normalized_content = self._normalize_match_text(content)
            raw_content = content.casefold()
            if any(
                marker in normalized_content
                for marker in ("email", "draft", "write", "compose", "send", "reply")
            ) or any(
                marker in raw_content
                for marker in (
                    "\uc774\uba54\uc77c",
                    "\uba54\uc77c",
                    "\uc791\uc131",
                    "\ubcf4\ub0b4",
                    "\ub2f5\uc7a5",
                )
            ):
                return content

        return None

    def _build_choose_piazza_course_response(
        self,
        courses: list[dict],
        message: str,
    ) -> str:
        prefers_korean = self._message_prefers_korean(message)
        course_lines = []
        for course in courses[:8]:
            course_name = course.get("name") or f"Canvas course {course.get('canvasCourseId')}"
            course_code = course.get("courseCode")
            if course_code and course_code not in course_name:
                course_name = f"{course_name} ({course_code})"
            course_lines.append(f"- {course_name}")

        if prefers_korean:
            if not course_lines:
                return (
                    "\uBB34\uC2A8 \uCF54\uC2A4 \uD53C\uC544\uC790\uC5D0 "
                    "\uC62C\uB9B4\uAE4C\uC694?\n\n"
                    "\uC544\uC9C1 \uB3D9\uAE30\uD654\uB41C Canvas \uCF54\uC2A4\uB97C "
                    "\uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4."
                )
            return (
                "\uBB34\uC2A8 \uCF54\uC2A4 \uD53C\uC544\uC790\uC5D0 \uC62C\uB9B4\uAE4C\uC694?\n\n"
                + "\n".join(course_lines)
            )

        if not course_lines:
            return (
                "Which course should I post this Piazza draft to?\n\n"
                "I could not load your synced Canvas courses yet."
            )

        return "Which course should I post this Piazza draft to?\n\n" + "\n".join(
            course_lines
        )

    def _build_choose_email_course_response(self, message: str) -> str:
        courses = self._fetch_available_courses()
        prefers_korean = self._message_prefers_korean(message)
        course_lines = []
        for course in courses[:8]:
            course_name = course.get("name") or f"Canvas course {course.get('canvasCourseId')}"
            course_code = course.get("courseCode")
            if course_code and course_code not in course_name:
                course_name = f"{course_name} ({course_code})"
            course_lines.append(f"- {course_name}")

        if prefers_korean:
            if not course_lines:
                return (
                    "\uc5b4\ub290 \uacfc\ubaa9\uc758 \uc774\uba54\uc77c\uc744 "
                    "\uc791\uc131\ud560\uae4c\uc694?\n\n"
                    "\uc544\uc9c1 \ub3d9\uae30\ud654\ub41c Canvas \uacfc\ubaa9\uc744 "
                    "\ubd88\ub7ec\uc624\uc9c0 \ubabb\ud588\uc2b5\ub2c8\ub2e4."
                )
            return (
                "\uc5b4\ub290 \uacfc\ubaa9\uc758 \uc774\uba54\uc77c\uc744 "
                "\uc791\uc131\ud560\uae4c\uc694?\n\n" + "\n".join(course_lines)
            )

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
            return (
                f"{course.course_name} \uCF54\uC2A4\uB294 Piazza\uAC00 "
                "\uB4F1\uB85D\uB418\uC9C0 \uC54A\uC740 \uCF54\uC2A4\uC785\uB2C8\uB2E4."
            )

        return f"{course.course_name} does not have Piazza registered in Canvas."

    def _attach_piazza_course_metadata(
        self,
        draft: str,
        course: ResolvedCourse,
    ) -> str:
        safe_course_name = (course.course_name or "").replace("\n", " ").strip()
        return (
            "PIAZZA_COURSE\n"
            f"CanvasCourseId: {course.canvas_course_id}\n"
            f"CourseName: {safe_course_name}\n"
            f"PiazzaCanvasUrl: {course.piazza_canvas_url or ''}\n"
            "END_PIAZZA_COURSE\n"
            f"{draft}"
        )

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

    def _select_email_recipient(
        self,
        message: str,
        recent_thread_messages: list[dict[str, str]],
        contacts: list[ContactCandidate],
        clarification_turn: bool,
    ) -> RecipientSelection | None:
        deterministic_selection = self._select_email_recipient_deterministically(
            message=message,
            contacts=contacts,
            clarification_turn=clarification_turn,
        )
        if deterministic_selection is not None:
            return deterministic_selection

        recent_context = list(recent_thread_messages)
        if recent_context and recent_context[-1]["role"] == "user" and recent_context[-1]["content"] == message:
            recent_context = recent_context[:-1]

        recent_context_lines = "\n".join(
            f"- {item['role']}: {anonymize_for_llm(item['content']) or item['content']}"
            for item in recent_context[-4:]
            if item["content"] and not item["content"].isspace()
        ) or "- none"
        contact_lines = "\n".join(
            (
                f"- {contact.contact_id} | role={contact.role} | "
                f"name={anonymize_for_llm(contact.name) or contact.name or 'Unknown'} | "
                f"email={anonymize_for_llm(contact.email) or contact.email or 'email not found'}"
            )
            for contact in contacts
        )
        prompt = (
            f"Latest user request:\n{anonymize_for_llm(message) or message}\n\n"
            f"Recent thread messages:\n{recent_context_lines}\n\n"
            f"Stored contacts:\n{contact_lines}"
        )

        try:
            response = self.email_recipient_router.invoke(
                [
                    ("system", EMAIL_RECIPIENT_SELECTION_PROMPT),
                    ("human", prompt),
                ]
            )
        except Exception:
            return None

        raw_decision = self._extract_text_content(response.content).strip()
        if raw_decision.upper() == "CLARIFY":
            return RecipientSelection(needs_clarification=True)

        for contact in contacts:
            if raw_decision == contact.contact_id:
                return RecipientSelection(selected_contact_id=contact.contact_id)

        return None

    def _select_email_recipient_deterministically(
        self,
        message: str,
        contacts: list[ContactCandidate],
        clarification_turn: bool,
    ) -> RecipientSelection | None:
        normalized_message = self._normalize_match_text(message)
        if not normalized_message:
            return None

        scored_contacts: list[tuple[ContactCandidate, int]] = []
        for contact in contacts:
            score = self._score_contact_against_message(normalized_message, contact)
            if score > 0:
                scored_contacts.append((contact, score))

        if not scored_contacts:
            return None

        scored_contacts.sort(key=lambda item: item[1], reverse=True)
        best_contact, best_score = scored_contacts[0]
        second_best_score = scored_contacts[1][1] if len(scored_contacts) > 1 else 0

        if best_score == second_best_score:
            return RecipientSelection(needs_clarification=True)

        minimum_score = 40 if clarification_turn else 80
        if best_score < minimum_score:
            return None

        return RecipientSelection(selected_contact_id=best_contact.contact_id)

    def _score_contact_against_message(
        self,
        normalized_message: str,
        contact: ContactCandidate,
    ) -> int:
        score = 0
        cleaned_name = self._clean_contact_name(contact.name)
        normalized_name = self._normalize_match_text(cleaned_name)
        family_name = self._normalize_match_text(
            self._extract_contact_family_name(contact.name)
        )
        given_name = self._normalize_match_text(
            self._extract_contact_given_name(contact.name)
        )

        if normalized_name and self._contains_phrase(normalized_message, normalized_name):
            score = max(score, 300)

        if family_name and self._contains_phrase(normalized_message, family_name):
            score = max(score, 120)

        if contact.role == "instructor" and family_name:
            for alias in (
                f"professor {family_name}",
                f"prof {family_name}",
                f"instructor {family_name}",
            ):
                if self._contains_phrase(normalized_message, alias):
                    score = max(score, 260)

        if contact.role == "ta" and family_name:
            for alias in (
                f"ta {family_name}",
                f"teaching assistant {family_name}",
            ):
                if self._contains_phrase(normalized_message, alias):
                    score = max(score, 240)

        if given_name and self._contains_phrase(normalized_message, given_name):
            score = max(score, 80)

        return score

    def _is_email_draft_request(
        self,
        message: str,
        recent_thread_messages: list[dict[str, str]],
    ) -> bool:
        recent_context = list(recent_thread_messages)
        if recent_context and recent_context[-1]["role"] == "user" and recent_context[-1]["content"] == message:
            recent_context = recent_context[:-1]

        payload = {
            "latest_user_request": anonymize_for_llm(message) or message,
            "recent_thread_messages": [
                {
                    "role": item["role"],
                    "content": anonymize_for_llm(item["content"]) or item["content"],
                }
                for item in recent_context[-4:]
                if item["content"] and not item["content"].isspace()
            ],
        }

        try:
            response = self.email_intent_classifier.invoke(
                [
                    ("system", EMAIL_INTENT_CLASSIFICATION_PROMPT),
                    ("human", json.dumps(payload, ensure_ascii=False, indent=2)),
                ]
            )
        except Exception:
            return False

        decision = self._extract_text_content(response.content).strip().upper()
        return decision == "SEND"

    def _is_recipient_clarification_turn(
        self,
        recent_thread_messages: list[dict[str, str]],
    ) -> bool:
        if len(recent_thread_messages) < 2:
            return False

        previous_message = recent_thread_messages[-2]
        return (
            previous_message["role"] == "assistant"
            and previous_message["content"].startswith(
                "Which stored contact should I draft this email to?"
            )
        )

    def _generate_email_draft(
        self,
        message: str,
        recent_thread_messages: list[dict[str, str]],
        contact_info: dict,
        contact: ContactCandidate,
        context_type: str | None,
        page_url: str | None,
        page_context: str | None,
    ) -> str:
        recent_context = list(recent_thread_messages)
        if recent_context and recent_context[-1]["role"] == "user" and recent_context[-1]["content"] == message:
            recent_context = recent_context[:-1]

        page_excerpt = None
        if page_context and should_include_page_context_for_specialized_draft(message):
            page_excerpt = page_context[:PAGE_CONTEXT_MAX_CHARS]

        payload = {
            "course_name": contact_info.get("courseName"),
            "latest_user_request": anonymize_for_llm(message) or message,
            "recent_thread_messages": [
                {
                    "role": item["role"],
                    "content": anonymize_for_llm(item["content"]) or item["content"],
                }
                for item in recent_context[-5:]
                if item["content"] and not item["content"].isspace()
            ],
            "selected_recipient": {
                "name": anonymize_for_llm(contact.name) or contact.name,
                "email": anonymize_for_llm(contact.email) or contact.email,
                "role": contact.role,
            },
            "stored_contact_guidance": {
                "preferred_contact_method": contact_info.get("preferredContactMethod"),
                "preferred_contact_notes": anonymize_for_llm(
                    contact_info.get("preferredContactNotes")
                )
                or contact_info.get("preferredContactNotes"),
            },
            "canvas_context": {
                "context_type": context_type,
                "page_url": page_url,
                "current_page_excerpt": anonymize_for_llm(page_excerpt) or page_excerpt,
            },
        }

        response = self.email_drafter.invoke(
            [
                ("system", EMAIL_DRAFT_GENERATION_PROMPT),
                ("human", json.dumps(payload, ensure_ascii=False, indent=2)),
            ]
        )
        draft = self._extract_text_content(response.content)
        normalized_draft = self._normalize_email_draft_salutation(draft, contact)
        return self._attach_email_recipient_metadata(normalized_draft, contact)

    def _generate_piazza_draft(
        self,
        message: str,
        recent_thread_messages: list[dict[str, str]],
        context_type: str | None,
        page_url: str | None,
        page_context: str | None,
        contact_info: dict | None,
    ) -> str:
        recent_context = list(recent_thread_messages)
        if recent_context and recent_context[-1]["role"] == "user" and recent_context[-1]["content"] == message:
            recent_context = recent_context[:-1]

        page_excerpt = (
            page_context[:PAGE_CONTEXT_MAX_CHARS]
            if page_context
            and should_include_page_context_for_specialized_draft(message)
            else None
        )
        requested_output_language = self._infer_requested_output_language(message)
        topic_request = self._extract_piazza_topic_request(message)
        payload = {
            "course_name": contact_info.get("courseName") if contact_info else None,
            "preferred_contact_method": contact_info.get("preferredContactMethod") if contact_info else None,
            "preferred_contact_notes": (
                anonymize_for_llm(contact_info.get("preferredContactNotes"))
                or contact_info.get("preferredContactNotes")
            )
            if contact_info
            else None,
            "latest_user_request": anonymize_for_llm(message) or message,
            "topic_request": anonymize_for_llm(topic_request) or topic_request,
            "requested_output_language": requested_output_language,
            "recent_thread_messages": [
                {
                    "role": item["role"],
                    "content": anonymize_for_llm(item["content"]) or item["content"],
                }
                for item in recent_context[-5:]
                if item["content"] and not item["content"].isspace()
            ],
            "canvas_context": {
                "context_type": context_type,
                "page_url": page_url,
                "current_page_excerpt": anonymize_for_llm(page_excerpt) or page_excerpt,
            },
        }

        response = self.piazza_drafter.invoke(
            [
                ("system", PIAZZA_DRAFT_GENERATION_PROMPT),
                ("human", json.dumps(payload, ensure_ascii=False, indent=2)),
            ]
        )
        raw_draft = self._extract_text_content(response.content)
        return self._normalize_piazza_draft(raw_draft)

    def _get_recent_thread_messages(self, db: Session, session_id: int) -> list[dict[str, str]]:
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
                "content": message.content,
            }
            for message in reversed(recent_messages)
            if message.content and not message.content.isspace()
        ]

    def _build_agent_message(
        self,
        anonymized_message: str,
        context_type: str | None,
        page_url: str | None,
        canvas_course_id: int | None,
    ) -> str:
        full_message = anonymized_message
        if context_type or page_url or canvas_course_id:
            context_parts = []
            if context_type:
                context_parts.append(f"Context: {context_type}")
            if page_url:
                context_parts.append(f"Page: {page_url}")
            if canvas_course_id:
                context_parts.append(f"Canvas Course ID: {canvas_course_id}")

            context_info = " | ".join(context_parts)
            full_message = f"[{context_info}]\n\n{anonymized_message}"

        return full_message

    def _infer_requested_output_language(self, message: str) -> str | None:
        raw_message = (message or "").casefold()

        if any(
            marker in raw_message
            for marker in ("\uC601\uC5B4\uB85C", "\uC601\uBB38\uC73C\uB85C")
        ):
            return "English"

        if any(
            marker in raw_message
            for marker in ("\uD55C\uAD6D\uC5B4\uB85C", "\uD55C\uAE00\uB85C")
        ):
            return "Korean"

        english_markers = (
            "in english",
            "english please",
            "write in english",
            "draft in english",
            "english version",
            "영어로",
            "영문으로",
        )
        korean_markers = (
            "in korean",
            "korean please",
            "write in korean",
            "draft in korean",
            "korean version",
            "한국어로",
            "한글로",
        )

        if any(marker in raw_message for marker in english_markers):
            return "English"

        if any(marker in raw_message for marker in korean_markers):
            return "Korean"

        return None

    def _extract_piazza_topic_request(self, message: str) -> str:
        # Simply return the original message - let the LLM handle extraction
        return (message or "").strip()

    def _is_pure_piazza_instruction_segment(self, segment: str) -> bool:
        if not self._is_piazza_draft_request(segment):
            return False

        cleaned_segment = self._strip_piazza_instruction_phrases(segment)
        normalized_segment = self._normalize_match_text(cleaned_segment)
        token_count = len(normalized_segment.split()) if normalized_segment else 0
        return token_count <= 3

    def _strip_piazza_instruction_phrases(self, value: str) -> str:
        cleaned_value = value or ""
        patterns = (
            r"\b(?:in english|in korean|english please|korean please|write|draft|compose|create|make|post)\b",
            r"(?:영어로|영문으로|한국어로|한글로|작성해줘|작성해주세요|작성해 줘|써줘|써 줘|만들어줘|만들어 줘|초안|게시|올려줘|올려 줘)",
            r"\b(?:piazza|discussion(?:\s+board)?|discussion post|ed discussion|ed post|question)\b",
            r"(?:피아자|피아짜|게시판|토론 게시판|질문글|질문 글)",
        )

        for pattern in patterns:
            cleaned_value = re.sub(pattern, " ", cleaned_value, flags=re.IGNORECASE)

        return re.sub(r"\s+", " ", cleaned_value).strip(" .,!?:;-")

    def _is_piazza_draft_request(self, message: str) -> bool:
        raw_message = (message or "").casefold()
        normalized_message = self._normalize_match_text(message)

        if not raw_message.strip() and not normalized_message:
            return False

        explicit_korean_platform_markers = (
            "\uD53C\uC544\uC790",
            "\uD1A0\uB860 \uAC8C\uC2DC\uD310",
            "\uAC8C\uC2DC\uD310",
        )
        explicit_korean_action_markers = (
            "\uC791\uC131",
            "\uCD08\uC548",
            "\uB9CC\uB4E4",
            "\uC9C8\uBB38",
            "\uAE00",
            "\uC62C\uB824",
        )
        if any(
            marker in raw_message for marker in explicit_korean_platform_markers
        ) and any(marker in raw_message for marker in explicit_korean_action_markers):
            return True

        english_platform_markers = (
            "piazza",
            "discussion board",
            "discussion post",
            "ed discussion",
            "ed post",
        )
        english_action_markers = (
            "draft",
            "write",
            "compose",
            "create",
            "make",
            "turn this into",
            "turn that into",
            "post",
            "question",
            "ask",
        )
        korean_platform_markers = (
            "piazza",
            "피아자",
            "피아짜",
            "토론 게시판",
            "게시판",
            "discussion",
        )
        korean_action_markers = (
            "작성",
            "초안",
            "써",
            "질문",
            "글",
            "게시",
            "올려",
            "올릴",
            "포스트",
        )

        english_match = any(
            marker in normalized_message for marker in english_platform_markers
        ) and any(marker in normalized_message for marker in english_action_markers)
        korean_match = any(marker in raw_message for marker in korean_platform_markers) and any(
            marker in raw_message for marker in korean_action_markers
        )

        if english_match or korean_match:
            return True

        # Treat direct "piazza + draft/post" requests as Piazza even when the
        # surrounding text is multilingual and normalization strips key tokens.
        return "piazza" in raw_message and any(
            marker in raw_message
            for marker in (
                "draft",
                "post",
                "write",
                "compose",
                "create",
                "작성",
                "초안",
                "질문",
                "게시",
                "올려",
            )
        )

    def _extract_text_content(self, content) -> str:
        if isinstance(content, str):
            return content

        if isinstance(content, list):
            text_parts: list[str] = []
            for item in content:
                if isinstance(item, str):
                    text_parts.append(item)
                elif isinstance(item, dict) and item.get("type") == "text":
                    text_parts.append(str(item.get("text", "")))
            return "\n".join(part for part in text_parts if part)

        return str(content)

    def _normalize_piazza_draft(self, draft: str) -> str:
        match = PIAZZA_DRAFT_PATTERN.search(draft)
        if match:
            title = match.group(1).strip()
            body = match.group(2).strip()
            return (
                "PIAZZA_DRAFT\n"
                f"Title: {title}\n"
                "Body:\n"
                f"{body}\n"
                "END_PIAZZA_DRAFT"
            )

        cleaned_draft = draft.strip()
        if not cleaned_draft:
            cleaned_draft = "Could someone clarify this question?"

        return (
            "PIAZZA_DRAFT\n"
            "Title: Question about the course\n"
            "Body:\n"
            f"{cleaned_draft}\n"
            "END_PIAZZA_DRAFT"
        )

    def _build_backend_headers(self) -> dict[str, str]:
        from app.request_context import get_canvas_token

        canvas_token = get_canvas_token()
        if not canvas_token:
            return {}
        return {"X-Canvas-Token": canvas_token}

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
            f"I found {contact.name or 'that contact'}, but I do not have a stored email "
            "address for them yet. Tell me the email address directly or sync the course "
            "contacts again."
        )

    def _normalize_email_draft_salutation(
        self,
        draft: str,
        contact: ContactCandidate,
    ) -> str:
        greeting = self._build_contact_greeting(contact)
        if not greeting or "Body:" not in draft:
            return draft

        body_prefix, body = draft.split("Body:", 1)
        end_marker = "\nEND_EMAIL_DRAFT"
        if end_marker in body:
            body_content, body_suffix = body.split(end_marker, 1)
            body_suffix = f"{end_marker}{body_suffix}"
        else:
            body_content = body
            body_suffix = ""

        normalized_body = self._replace_opening_greeting(body_content, greeting)
        return f"{body_prefix}Body:{normalized_body}{body_suffix}"

    def _replace_opening_greeting(self, body: str, greeting: str) -> str:
        lines = body.splitlines()
        if not lines:
            return f"\n{greeting}\n"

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
            lines.append(greeting)

        return "\n" + "\n".join(lines)

    def _build_contact_greeting(self, contact: ContactCandidate) -> str | None:
        if contact.role == "instructor":
            family_name = self._extract_contact_family_name(contact.name)
            if family_name:
                return f"Dear Professor {family_name},"
            return "Dear Professor,"

        cleaned_name = self._clean_contact_name(contact.name)
        if cleaned_name:
            return f"Dear {cleaned_name},"
        return None

    def _extract_contact_family_name(self, name: str | None) -> str | None:
        cleaned_name = self._clean_contact_name(name)
        if not cleaned_name:
            return None

        parts = cleaned_name.split()
        if len(parts) < 2:
            return None

        return parts[-1]

    def _extract_contact_given_name(self, name: str | None) -> str | None:
        cleaned_name = self._clean_contact_name(name)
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

    def _normalize_match_text(self, value: str | None) -> str:
        if not value:
            return ""

        normalized = unicodedata.normalize("NFKD", value)
        without_marks = "".join(
            character for character in normalized if not unicodedata.combining(character)
        )
        lowered = without_marks.casefold()
        collapsed = re.sub(r"[^a-z0-9]+", " ", lowered)
        return re.sub(r"\s+", " ", collapsed).strip()

    def _contains_phrase(self, normalized_text: str, phrase: str) -> bool:
        if not normalized_text or not phrase:
            return False

        return re.search(rf"\b{re.escape(phrase)}\b", normalized_text) is not None

    def _attach_email_recipient_metadata(
        self,
        draft: str,
        contact: ContactCandidate,
    ) -> str:
        return (
            "EMAIL_RECIPIENT\n"
            f"Name: {self._clean_contact_name(contact.name) or ''}\n"
            f"Email: {contact.email or ''}\n"
            f"Role: {contact.role}\n"
            "END_EMAIL_RECIPIENT\n"
            f"{draft}"
        )

    def _build_citations(
        self,
        thread_id: str,
        context_type: str | None,
        page_url: str | None,
        canvas_course_id: int | None,
    ) -> list[str]:
        citations = []
        if context_type:
            citations.append(f"Canvas context: {context_type}")
        if page_url:
            citations.append(f"Page URL: {page_url}")
        if canvas_course_id:
            citations.append(f"Canvas course ID: {canvas_course_id}")
        citations.append(f"Thread ID: {thread_id}")
        return citations

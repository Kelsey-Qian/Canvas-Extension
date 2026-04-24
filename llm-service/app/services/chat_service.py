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

SPRING_BOOT_URL = os.getenv("SPRING_BOOT_URL", "http://localhost:8080")
PAGE_CONTEXT_MAX_CHARS = 4000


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

        with phi_session():
            recent_thread_messages = self._get_recent_thread_messages(db, session.id)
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
                anonymized_page_context = anonymize_for_llm(page_context)
                full_message = self._build_agent_message(
                    anonymized_message=anonymized_message,
                    anonymized_page_context=anonymized_page_context,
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
        }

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
        if canvas_course_id is None:
            return DraftResolution()

        contact_info = self._fetch_course_contact_info(canvas_course_id)
        if not contact_info:
            return DraftResolution()

        contacts = self._build_contact_candidates(contact_info)
        if not contacts:
            return DraftResolution()

        clarification_turn = self._is_recipient_clarification_turn(recent_thread_messages)
        if not clarification_turn and not self._is_email_draft_request(
            message=message,
            recent_thread_messages=recent_thread_messages,
        ):
            return DraftResolution()

        decision = self._select_email_recipient(
            message=message,
            recent_thread_messages=recent_thread_messages,
            contacts=contacts,
            clarification_turn=clarification_turn,
        )
        if decision is None:
            return DraftResolution()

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
            message=message,
            recent_thread_messages=recent_thread_messages,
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
                    f"{SPRING_BOOT_URL}/api/courses/canvas/{canvas_course_id}/contact-info"
                )
                response.raise_for_status()
                return response.json()
        except Exception:
            return None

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
        if page_context:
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
        anonymized_page_context: str | None,
        context_type: str | None,
        page_url: str | None,
        canvas_course_id: int | None,
    ) -> str:
        full_message = anonymized_message
        if context_type or page_url or canvas_course_id or anonymized_page_context:
            context_parts = []
            if context_type:
                context_parts.append(f"Context: {context_type}")
            if page_url:
                context_parts.append(f"Page: {page_url}")
            if canvas_course_id:
                context_parts.append(f"Canvas Course ID: {canvas_course_id}")

            context_info = " | ".join(context_parts)
            full_message = f"[{context_info}]\n\n{anonymized_message}"

            if anonymized_page_context:
                full_message += (
                    f"\n\n---\nCurrent Page Content:\n{anonymized_page_context}\n---"
                )

        return full_message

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

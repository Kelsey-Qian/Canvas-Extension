import json
import os
import re
import unicodedata
from dataclasses import dataclass

import httpx
from sqlalchemy.orm import Session
from app.llm.model import get_chat_agent
from app.models import ChatSession, ChatMessage
from app.llm.phi_middleware import (
    anonymize_for_llm,
    deanonymize_from_llm,
    phi_session,
)

SPRING_BOOT_URL = os.getenv("SPRING_BOOT_URL", "http://localhost:8080")
CONTACT_NAME_STOP_WORDS = {
    "professor",
    "prof",
    "instructor",
    "lecturer",
    "faculty",
    "teaching",
    "assistant",
    "course",
    "staff",
    "ta",
    "dr",
}
EMAIL_CHANNEL_TERMS = (
    "email",
    "mail",
    "gmail",
    "outlook",
    "이메일",
    "메일",
)
EMAIL_ACTION_TERMS = (
    "draft",
    "write",
    "compose",
    "send",
    "reply",
    "message",
    "초안",
    "작성",
    "써",
    "보내",
    "보낼",
    "메시지",
    "메세지",
)
RECIPIENT_ROLE_TERMS = (
    "professor",
    "instructor",
    "ta",
    "교수",
    "교수님",
    "조교",
)


@dataclass
class ContactCandidate:
    name: str | None
    email: str | None
    role: str


@dataclass
class DraftResolution:
    direct_response: str | None = None
    resolved_contact: ContactCandidate | None = None


class ChatService:
    def __init__(self):
        self.agent = get_chat_agent()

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
        # Step 1: Resolve or create ChatSession
        if thread_id:
            # Find existing session
            session = db.query(ChatSession).filter(ChatSession.id == int(thread_id)).first()
            if not session:
                raise ValueError(f"Chat session {thread_id} not found")
        else:
            # Create new session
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

        # Persist the original transcript text to DB. PHI masking is applied at
        # the LLM boundary, not in the user-facing chat history.
        user_message = ChatMessage(
            session_id=session.id,
            role_type="user",
            content=message,
        )
        db.add(user_message)
        db.commit()

        draft_resolution = self._resolve_email_draft_request(
            db=db,
            session_id=session.id,
            canvas_course_id=canvas_course_id,
            message=message,
        )

        if draft_resolution.direct_response is not None:
            answer = draft_resolution.direct_response
            citations = self._build_citations(thread_id, context_type, page_url, canvas_course_id)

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

        with phi_session():
            # Step 2: Anonymize PHI in user message (if enabled)
            anonymized_message = anonymize_for_llm(message) or message
            anonymized_page_context = anonymize_for_llm(page_context)

            # Step 3: Build context-aware message for LLM (using anonymized)
            full_message = anonymized_message
            if context_type or page_url or canvas_course_id or page_context:
                context_parts = []
                if context_type:
                    context_parts.append(f"Context: {context_type}")
                if page_url:
                    context_parts.append(f"Page: {page_url}")
                if canvas_course_id:
                    context_parts.append(f"Canvas Course ID: {canvas_course_id}")

                context_info = " | ".join(context_parts)
                full_message = f"[{context_info}]\n\n{anonymized_message}"

                # Include current page content if available
                if anonymized_page_context:
                    full_message += (
                        f"\n\n---\nCurrent Page Content:\n{anonymized_page_context}\n---"
                    )

            if draft_resolution.resolved_contact is not None:
                resolved_name = (
                    anonymize_for_llm(draft_resolution.resolved_contact.name)
                    or draft_resolution.resolved_contact.name
                    or "the selected recipient"
                )
                resolved_email = (
                    anonymize_for_llm(draft_resolution.resolved_contact.email)
                    or draft_resolution.resolved_contact.email
                    or "email unavailable"
                )
                full_message = (
                    "[Resolved email recipient]\n"
                    f"Name: {resolved_name}\n"
                    f"Email: {resolved_email}\n"
                    f"Role: {draft_resolution.resolved_contact.role}\n"
                    "The user explicitly wants an email draft or to send an email"
                    " to this recipient. Use this exact recipient, do not say the"
                    " email is missing, and return the response in EMAIL_DRAFT"
                    " format only.\n\n"
                    f"{full_message}"
                )

            # Step 4: Call LLM with thread_id for conversation history
            config = {"configurable": {"thread_id": thread_id}}

            result = self.agent.invoke(
                {"messages": [{"role": "user", "content": full_message}]},
                config=config,
            )

            messages = result["messages"]
            answer = messages[-1].content if messages else "No response generated."

            # Step 5: Restore masked values in the model answer for the UI.
            deanonymized_answer = deanonymize_from_llm(answer) or answer

        # Generate citations
        citations = self._build_citations(thread_id, context_type, page_url, canvas_course_id)

        # Save the user-visible answer so transcript reloads keep the restored
        # values instead of masked placeholders.
        assistant_message = ChatMessage(
            session_id=session.id,
            role_type="assistant",
            content=deanonymized_answer,
            citations_json=json.dumps(citations) if citations else None,
        )
        db.add(assistant_message)
        db.commit()

        # Return response with de-anonymized answer
        return {
            "threadId": thread_id,
            "answer": deanonymized_answer,  # User sees original PHI
            "citations": citations,
        }

    def _resolve_email_draft_request(
        self,
        db: Session,
        session_id: int,
        canvas_course_id: int | None,
        message: str,
    ) -> DraftResolution:
        if canvas_course_id is None or not self._is_email_draft_request(message):
            return DraftResolution()

        contact_info = self._fetch_course_contact_info(canvas_course_id)
        if not contact_info:
            return DraftResolution()

        contacts = self._build_contact_candidates(contact_info)
        if not contacts:
            return DraftResolution()

        recent_user_messages = self._get_recent_user_messages(db, session_id)
        resolved_contact = self._resolve_contact_from_messages(
            [message, *recent_user_messages],
            contacts,
        )

        if resolved_contact is None:
            if len(contacts) == 1:
                return DraftResolution(resolved_contact=contacts[0])

            return DraftResolution(
                direct_response=self._build_choose_recipient_response(message, contacts)
            )

        if not resolved_contact.email:
            return DraftResolution(
                direct_response=self._build_missing_email_response(message, resolved_contact)
            )

        return DraftResolution(resolved_contact=resolved_contact)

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
        for role_key, role_label in (("instructors", "instructor"), ("tas", "ta")):
            for contact in contact_info.get(role_key) or []:
                if not contact:
                    continue
                contacts.append(
                    ContactCandidate(
                        name=contact.get("name"),
                        email=contact.get("email"),
                        role=role_label,
                    )
                )

        return contacts

    def _is_email_draft_request(self, message: str) -> bool:
        has_email_channel = self._contains_any_term(message, EMAIL_CHANNEL_TERMS)
        has_action = self._contains_any_term(message, EMAIL_ACTION_TERMS)
        has_role = self._contains_any_term(message, RECIPIENT_ROLE_TERMS)

        if has_email_channel and has_action:
            return True

        return has_role and has_action

    def _get_recent_user_messages(self, db: Session, session_id: int) -> list[str]:
        recent_messages = (
            db.query(ChatMessage)
            .filter(
                ChatMessage.session_id == session_id,
                ChatMessage.role_type == "user",
            )
            .order_by(ChatMessage.id.desc())
            .limit(4)
            .all()
        )

        return [
            message.content
            for message in reversed(recent_messages)
            if message.content and not message.content.isspace()
        ]

    def _resolve_contact_from_messages(
        self,
        messages: list[str],
        contacts: list[ContactCandidate],
    ) -> ContactCandidate | None:
        best_match: tuple[ContactCandidate, int] | None = None
        second_best_score = 0

        for text in messages:
            if not text:
                continue

            for contact in contacts:
                score = self._score_contact_against_text(text, contact)
                if score <= 0:
                    continue

                if best_match is None or score > best_match[1]:
                    second_best_score = best_match[1] if best_match else 0
                    best_match = (contact, score)
                elif score > second_best_score:
                    second_best_score = score

        if best_match is None or best_match[1] == second_best_score:
            return None

        return best_match[0]

    def _score_contact_against_text(self, text: str, contact: ContactCandidate) -> int:
        normalized_text = self._normalize_match_text(text)
        if not normalized_text.strip():
            return 0

        score = 0
        normalized_name = self._normalize_match_text(contact.name or "")
        if normalized_name and normalized_name in normalized_text:
            score += 180

        normalized_email = self._normalize_match_text(contact.email or "")
        if normalized_email and normalized_email in normalized_text:
            score += 220

        tokens = self._get_contact_name_tokens(contact.name or "")
        if tokens:
            last_token = tokens[-1]
            if self._contains_whole_word(normalized_text, last_token):
                score += 80

            for token in tokens[:-1]:
                if self._contains_whole_word(normalized_text, token):
                    score += 25

        return score

    def _get_contact_name_tokens(self, name: str) -> list[str]:
        normalized_name = self._normalize_match_text(name)
        tokens = re.split(r"[^a-z0-9]+", normalized_name)
        return [
            token
            for token in tokens
            if len(token) >= 2 and token not in CONTACT_NAME_STOP_WORDS
        ]

    def _contains_whole_word(self, text: str, token: str) -> bool:
        return re.search(rf"\b{re.escape(token)}\b", text) is not None

    def _contains_any_term(self, text: str, terms: tuple[str, ...]) -> bool:
        raw_text = (text or "").casefold()
        normalized_text = self._normalize_match_text(text)
        return any(
            term.casefold() in raw_text or term.casefold() in normalized_text
            for term in terms
        )

    def _normalize_match_text(self, value: str) -> str:
        normalized = unicodedata.normalize("NFKD", value or "")
        without_marks = "".join(
            character for character in normalized if not unicodedata.combining(character)
        )
        return without_marks.casefold()

    def _build_choose_recipient_response(
        self,
        message: str,
        contacts: list[ContactCandidate],
    ) -> str:
        contact_lines = [
            f"- {contact.name or 'Unknown'} ({contact.email or 'email not found'})"
            for contact in contacts
        ]
        if self._prefers_korean(message):
            return (
                "어느 교수님이나 TA에게 보낼지 먼저 정해주세요.\n\n"
                + "\n".join(contact_lines)
                + "\n\n정해주시면 바로 이메일 초안을 작성해드릴게요."
            )

        return (
            "Please tell me which instructor or TA you want to email.\n\n"
            + "\n".join(contact_lines)
            + "\n\nOnce you choose one, I'll draft the email right away."
        )

    def _build_missing_email_response(
        self,
        message: str,
        contact: ContactCandidate,
    ) -> str:
        if self._prefers_korean(message):
            return (
                f"저장된 연락처에는 {contact.name or '해당 담당자'}의 이메일이 없습니다. "
                "다른 교수님이나 TA를 선택하거나 이메일 주소를 직접 알려주세요."
            )

        return (
            f"I don't have a stored email address for {contact.name or 'that contact'}. "
            "Choose a different instructor or TA, or give me the email address directly."
        )

    def _prefers_korean(self, text: str) -> bool:
        return any("\uac00" <= character <= "\ud7a3" for character in text)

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

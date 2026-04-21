import uuid
import json
from sqlalchemy.orm import Session
from app.llm.model import get_chat_agent
from app.models import ChatSession, ChatMessage
from app.llm.phi_middleware import anonymize_phi, deanonymize_phi
from app.core.config import settings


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

        # Step 2: Anonymize PHI in user message (if enabled)
        anonymized_message = message
        if settings.phi_anonymization_enabled:
            anonymized_message = anonymize_phi(message)

        # Save anonymized message to DB
        user_message = ChatMessage(
            session_id=session.id,
            role_type="user",
            content=anonymized_message,
        )
        db.add(user_message)
        db.commit()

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
            full_message = f"[{context_info}]\n\n{message}"

            # Include current page content if available
            if page_context:
                full_message += f"\n\n---\nCurrent Page Content:\n{page_context}\n---"

        # Step 4: Call LLM with thread_id for conversation history
        config = {"configurable": {"thread_id": thread_id}}

        result = self.agent.invoke(
            {"messages": [{"role": "user", "content": full_message}]},
            config=config,
        )

        messages = result["messages"]
        answer = messages[-1].content if messages else "No response generated."

        # Step 5: Generate citations
        citations = []
        if context_type:
            citations.append(f"Canvas context: {context_type}")
        if page_url:
            citations.append(f"Page URL: {page_url}")
        if canvas_course_id:
            citations.append(f"Canvas course ID: {canvas_course_id}")
        citations.append(f"Thread ID: {thread_id}")

        # Step 6: Save assistant message to DB (anonymized)
        assistant_message = ChatMessage(
            session_id=session.id,
            role_type="assistant",
            content=answer,  # Still anonymized
            citations_json=json.dumps(citations) if citations else None,
        )
        db.add(assistant_message)
        db.commit()

        # Step 7: De-anonymize response for user (restore original PHI)
        deanonymized_answer = answer
        if settings.phi_anonymization_enabled:
            deanonymized_answer = deanonymize_phi(answer)

        # Return response with de-anonymized answer
        return {
            "threadId": thread_id,
            "answer": deanonymized_answer,  # User sees original PHI
            "citations": citations,
        }

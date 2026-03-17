from sqlalchemy import Column, DateTime, ForeignKey, JSON, BigInteger, String, Text
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from app.database import Base


class ChatSession(Base):
    """SQLAlchemy model for persisted chat sessions."""

    __tablename__ = "chat_session"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id = Column(BigInteger, nullable=False)
    course_id = Column(BigInteger, nullable=True)
    title = Column(String(255), nullable=False)
    canvas_page_url = Column(String(512))
    canvas_context_type = Column(String(100))
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    messages = relationship("ChatMessage", back_populates="session")


class ChatMessage(Base):
    """SQLAlchemy model for individual messages inside a chat session."""

    __tablename__ = "chat_message"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    session_id = Column(BigInteger, ForeignKey("chat_session.id", ondelete="CASCADE"), nullable=False)
    role_type = Column(String(50), nullable=False)
    content = Column(Text, nullable=False)
    citations_json = Column(JSON)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)

    session = relationship("ChatSession", back_populates="messages")


class CourseDocument(Base):
    """Stored course content prepared for retrieval and LLM workflows."""

    __tablename__ = "course_document"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    course_id = Column(BigInteger, nullable=False)
    source_type = Column(String(50), nullable=False)
    source_identifier = Column(String(255))
    title = Column(String(255), nullable=False)
    content_text = Column(Text, nullable=False)
    source_url = Column(String(512))
    last_synced = Column(DateTime)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)


class DocumentChunk(Base):
    """Chunked document segments that belong to a stored course document."""

    __tablename__ = "document_chunk"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    document_id = Column(BigInteger, ForeignKey("course_document.id", ondelete="CASCADE"), nullable=False)
    chunk_index = Column(BigInteger, nullable=False)
    content_text = Column(Text, nullable=False)
    metadata_json = Column(JSON)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)

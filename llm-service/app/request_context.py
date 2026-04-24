from contextlib import contextmanager
from contextvars import ContextVar


_canvas_token: ContextVar[str | None] = ContextVar("canvas_token", default=None)
_canvas_context_type: ContextVar[str | None] = ContextVar(
    "canvas_context_type",
    default=None,
)
_canvas_page_url: ContextVar[str | None] = ContextVar("canvas_page_url", default=None)
_canvas_page_context: ContextVar[str | None] = ContextVar(
    "canvas_page_context",
    default=None,
)
_canvas_course_id: ContextVar[int | None] = ContextVar("canvas_course_id", default=None)
_thread_id: ContextVar[str | None] = ContextVar("thread_id", default=None)


@contextmanager
def request_context(
    canvas_token: str | None = None,
    *,
    context_type: str | None = None,
    page_url: str | None = None,
    page_context: str | None = None,
    canvas_course_id: int | None = None,
    thread_id: str | None = None,
):
    token = _canvas_token.set(canvas_token.strip() if canvas_token else None)
    context_type_token = _canvas_context_type.set(
        context_type.strip() if context_type else None
    )
    page_url_token = _canvas_page_url.set(page_url.strip() if page_url else None)
    page_context_token = _canvas_page_context.set(
        page_context.strip() if page_context else None
    )
    canvas_course_id_token = _canvas_course_id.set(canvas_course_id)
    thread_id_token = _thread_id.set(thread_id.strip() if thread_id else None)
    try:
        yield
    finally:
        _thread_id.reset(thread_id_token)
        _canvas_course_id.reset(canvas_course_id_token)
        _canvas_page_context.reset(page_context_token)
        _canvas_page_url.reset(page_url_token)
        _canvas_context_type.reset(context_type_token)
        _canvas_token.reset(token)


def get_canvas_token() -> str | None:
    return _canvas_token.get()


def get_canvas_context_type() -> str | None:
    return _canvas_context_type.get()


def get_canvas_page_url() -> str | None:
    return _canvas_page_url.get()


def get_canvas_page_context() -> str | None:
    return _canvas_page_context.get()


def get_canvas_course_id() -> int | None:
    return _canvas_course_id.get()


def get_thread_id() -> str | None:
    return _thread_id.get()

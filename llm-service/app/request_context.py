from contextlib import contextmanager
from contextvars import ContextVar


_canvas_token: ContextVar[str | None] = ContextVar("canvas_token", default=None)


@contextmanager
def request_context(canvas_token: str | None = None):
    token = _canvas_token.set(canvas_token.strip() if canvas_token else None)
    try:
        yield
    finally:
        _canvas_token.reset(token)


def get_canvas_token() -> str | None:
    return _canvas_token.get()

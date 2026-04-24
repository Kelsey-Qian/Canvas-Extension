import os

import httpx

from app.llm.phi_middleware import anonymize_for_llm
from app.request_context import get_canvas_token

SPRING_BOOT_URL = os.getenv("SPRING_BOOT_URL", "http://localhost:8080")


def sanitize_tool_output(text: str) -> str:
    return anonymize_for_llm(text) or text


def build_backend_headers() -> dict[str, str]:
    canvas_token = get_canvas_token()
    if not canvas_token:
        return {}
    return {"X-Canvas-Token": canvas_token}


def request_json(
    method: str,
    path: str,
    *,
    timeout: float = 10.0,
    payload: dict | None = None,
) -> dict | list | None:
    request_kwargs: dict[str, object] = {
        "method": method,
        "url": f"{SPRING_BOOT_URL}{path}",
        "headers": build_backend_headers(),
    }
    if payload is not None:
        request_kwargs["json"] = payload

    with httpx.Client(timeout=timeout) as client:
        response = client.request(**request_kwargs)
        response.raise_for_status()
        if not response.content:
            return None
        return response.json()


def resolve_local_course_id(canvas_course_id: int) -> int | None:
    courses = request_json("GET", "/api/courses") or []
    matching_course = next(
        (
            course
            for course in courses
            if course.get("canvasCourseId") == canvas_course_id
        ),
        None,
    )
    if matching_course:
        return matching_course.get("id")

    synced_courses = request_json("POST", "/api/courses/sync", timeout=30.0) or []
    synced_match = next(
        (
            course
            for course in synced_courses
            if course.get("canvasCourseId") == canvas_course_id
        ),
        None,
    )
    if synced_match:
        return synced_match.get("id")

    return None

from langchain_core.tools import tool

from app.request_context import (
    get_canvas_context_type,
    get_canvas_course_id,
    get_canvas_page_context,
    get_canvas_page_url,
)
from app.tools.backend_client import sanitize_tool_output


PAGE_TOOL_MAX_CHARS = 4000


@tool
def get_current_canvas_page() -> str:
    """
    Inspect the currently visible Canvas page from the browser extension.
    Use this only when the user explicitly asks about the current page/screen,
    or when the answer depends on what is visibly shown right now. If page
    inspection is not enough, use the other course tools as well.
    """
    context_type = get_canvas_context_type()
    page_url = get_canvas_page_url()
    page_context = get_canvas_page_context()
    canvas_course_id = get_canvas_course_id()

    if not any((context_type, page_url, page_context, canvas_course_id)):
        return sanitize_tool_output(
            "Current Canvas page content is not available in this request."
        )

    result = ["Current Canvas page inspection:"]

    if context_type:
        result.append(f"- Context type: {context_type}")
    if page_url:
        result.append(f"- Page URL: {page_url}")
    if canvas_course_id is not None:
        result.append(f"- Canvas course ID: {canvas_course_id}")

    if page_context:
        result.append("Page content:")
        result.append(page_context[:PAGE_TOOL_MAX_CHARS])
    else:
        result.append("Page content was not provided by the client.")

    return sanitize_tool_output("\n".join(result))

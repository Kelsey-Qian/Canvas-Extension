import json
import httpx
from langchain_core.tools import tool

from app.tools.backend_client import build_backend_headers, sanitize_tool_output
from app.tools.backend_client import SPRING_BOOT_URL


@tool
def get_course_assignments(course_id: int) -> str:
    """
    Fetch course assignments including titles, descriptions, due dates, and points.
    Use this tool when user asks about assignments, homework, projects, or due dates.

    Args:
        course_id: The Canvas course ID

    Returns:
        Course assignments as a formatted string
    """
    try:
        with httpx.Client(timeout=10.0) as client:
            url = f"{SPRING_BOOT_URL}/api/assignments/course/{course_id}"
            response = client.get(url, headers=build_backend_headers())

            if response.status_code == 200 and not response.json():
                sync_url = f"{SPRING_BOOT_URL}/api/assignments/course/{course_id}/sync"
                response = client.post(sync_url, headers=build_backend_headers())

            response.raise_for_status()
            assignments = response.json()

            if not assignments:
                return sanitize_tool_output(
                    f"No assignments found for course {course_id}"
                )

            result = [f"Found {len(assignments)} assignment(s) for course {course_id}:\n"]
            for assignment in assignments:
                result.append(f"## {assignment['title']}")
                if assignment.get('dueAt'):
                    result.append(f"Due: {assignment['dueAt']}")
                if assignment.get('pointsPossible'):
                    result.append(f"Points: {assignment['pointsPossible']}")
                if assignment.get('description'):
                    # Show full description (no limit)
                    result.append(f"Description: {assignment['description']}")
                if assignment.get('htmlUrl'):
                    result.append(f"URL: {assignment['htmlUrl']}")

                # Parse and display rubric if available
                if assignment.get('rubricJson'):
                    try:
                        rubric = json.loads(assignment['rubricJson'])
                        if rubric and isinstance(rubric, list) and len(rubric) > 0:
                            result.append("\n### Grading Rubric:")
                            for criterion in rubric:
                                if isinstance(criterion, dict):
                                    result.append(f"\n**{criterion.get('description', 'Criterion')}**")
                                    if criterion.get('points'):
                                        result.append(f"  Points: {criterion['points']}")
                                    if criterion.get('long_description'):
                                        result.append(f"  {criterion['long_description']}")
                                    if criterion.get('ratings'):
                                        result.append("  Rating levels:")
                                        for rating in criterion['ratings'][:3]:  # Show top 3 ratings
                                            if isinstance(rating, dict):
                                                result.append(f"    - {rating.get('description', 'N/A')}: {rating.get('points', 0)} pts")
                    except json.JSONDecodeError:
                        pass  # Skip if rubric JSON is invalid

                result.append("\n" + "-" * 50 + "\n")

            return sanitize_tool_output("\n".join(result))

    except Exception as e:
        return sanitize_tool_output(f"Error fetching assignments: {str(e)}")


@tool
def sync_course_assignments(course_id: int) -> str:
    """
    Synchronize and update course assignments from Canvas.
    Use this when user explicitly asks to refresh or update assignment data.

    Args:
        course_id: The Canvas course ID

    Returns:
        Confirmation message with number of assignments synced
    """
    try:
        with httpx.Client(timeout=30.0) as client:
            url = f"{SPRING_BOOT_URL}/api/assignments/course/{course_id}/sync"
            response = client.post(url, headers=build_backend_headers())
            response.raise_for_status()
            assignments = response.json()

            return sanitize_tool_output(
                f"Successfully synced {len(assignments)} assignments for course {course_id}"
            )

    except Exception as e:
        return sanitize_tool_output(f"Error syncing assignments: {str(e)}")

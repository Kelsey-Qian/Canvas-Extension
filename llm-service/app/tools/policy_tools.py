import httpx
from langchain_core.tools import tool

from app.tools.backend_client import (
    SPRING_BOOT_URL,
    build_backend_headers,
    sanitize_tool_output,
)


@tool
def get_course_list() -> str:
    """
    Get list of all user's courses with course IDs and names.
    Use this when user mentions a course by name but you need the course ID.

    Returns:
        List of courses with IDs, names, and course codes in formatted string
    """
    try:
        with httpx.Client(timeout=10.0) as client:
            url = f"{SPRING_BOOT_URL}/api/courses"
            response = client.get(url, headers=build_backend_headers())

            if response.status_code == 200 and not response.json():
                sync_url = f"{SPRING_BOOT_URL}/api/courses/sync"
                response = client.post(sync_url, headers=build_backend_headers())

            response.raise_for_status()
            courses = response.json()

            result = ["Available courses:"]
            for course in courses:
                result.append(
                    f"- ID: {course['canvasCourseId']}, "
                    f"Name: {course['name']}, "
                    f"Code: {course['courseCode']}"
                )

            return sanitize_tool_output("\n".join(result))

    except Exception as e:
        return sanitize_tool_output(f"Error fetching courses: {str(e)}")


@tool
def get_course_policy(course_id: int) -> str:
    """
    Fetch course policy information including syllabus and policy pages.
    Use this tool when user asks about course policies, rules, grading, deadlines, etc.

    Args:
        course_id: The Canvas course ID

    Returns:
        Course policy information as a formatted string
    """
    try:
        with httpx.Client(timeout=10.0) as client:
            url = f"{SPRING_BOOT_URL}/api/policies/course/{course_id}"
            response = client.get(url, headers=build_backend_headers())

            if response.status_code == 200 and not response.json():
                sync_url = f"{SPRING_BOOT_URL}/api/policies/course/{course_id}/sync"
                response = client.post(sync_url, headers=build_backend_headers())

            response.raise_for_status()
            policies = response.json()

            if not policies:
                return sanitize_tool_output(
                    f"No policy information found for course {course_id}"
                )

            result = [f"Found {len(policies)} policy document(s) for course {course_id}:\n"]
            for policy in policies:
                result.append(f"## {policy['title']}")
                result.append(f"Source: {policy['sourceType']}")
                content = policy['contentText'].replace('<p>', '').replace('</p>', '\n')
                content = content.replace('<h1>', '\n# ').replace('</h1>', '\n')
                content = content.replace('<h2>', '\n## ').replace('</h2>', '\n')
                result.append(content[:1000])
                result.append("\n" + "-" * 50 + "\n")

            return sanitize_tool_output("\n".join(result))

    except Exception as e:
        return sanitize_tool_output(f"Error fetching policy: {str(e)}")


@tool
def get_course_contact_info(course_id: int) -> str:
    """
    Fetch the stored teaching-team contact details and preferred communication
    channel for a course.

    Args:
        course_id: The Canvas course ID

    Returns:
        A formatted summary of instructor/TA emails and communication guidance
    """
    try:
        with httpx.Client(timeout=10.0) as client:
            url = f"{SPRING_BOOT_URL}/api/courses/canvas/{course_id}/contact-info"
            response = client.get(url, headers=build_backend_headers())
            response.raise_for_status()
            contact = response.json()

            result = [f"Course contact info for {contact['courseName']}:"]
            instructors = contact.get("instructors") or []
            tas = contact.get("tas") or []
            if instructors:
                result.append("- Instructors:")
                for instructor in instructors:
                    result.append(
                        f"  - {instructor.get('name') or 'Unknown'}"
                        f" ({instructor.get('email') or 'email not found'})"
                    )
            else:
                result.append(f"- Instructor: {contact.get('instructorName') or 'Unknown'}")
                result.append(
                    f"- Instructor email: {contact.get('instructorEmail') or 'Not found'}"
                )

            if tas:
                result.append("- TAs:")
                for ta in tas:
                    result.append(
                        f"  - {ta.get('name') or 'Unknown'}"
                        f" ({ta.get('email') or 'email not found'})"
                    )
            else:
                result.append(f"- TA: {contact.get('taName') or 'Unknown'}")
                result.append(f"- TA email: {contact.get('taEmail') or 'Not found'}")

            result.append(
                f"- Preferred contact method: {contact.get('preferredContactMethod') or 'Not found'}"
            )
            if contact.get("preferredContactNotes"):
                result.append(f"- Contact notes: {contact['preferredContactNotes']}")
            if contact.get("recommendedComposeTarget"):
                result.append(
                    f"- Recommended compose target: {contact['recommendedComposeTarget']}"
                )

            return sanitize_tool_output("\n".join(result))

    except Exception as e:
        return sanitize_tool_output(f"Error fetching contact info: {str(e)}")


@tool
def sync_course_policy(course_id: int) -> str:
    """
    Synchronize and update course policy information from Canvas.
    Use this when user explicitly asks to refresh or update policy data.

    Args:
        course_id: The Canvas course ID

    Returns:
        Confirmation message with number of policies synced
    """
    try:
        with httpx.Client(timeout=30.0) as client:
            url = f"{SPRING_BOOT_URL}/api/policies/course/{course_id}/sync"
            response = client.post(url, headers=build_backend_headers())
            response.raise_for_status()
            policies = response.json()

            return sanitize_tool_output(
                f"Successfully synced {len(policies)} policy documents for course {course_id}"
            )

    except Exception as e:
        return sanitize_tool_output(f"Error syncing policy: {str(e)}")

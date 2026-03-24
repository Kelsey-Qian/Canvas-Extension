from langchain_core.tools import tool
import httpx
import os

SPRING_BOOT_URL = os.getenv("SPRING_BOOT_URL", "http://localhost:8080")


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
            response = client.get(url)

            if response.status_code == 200 and not response.json():
                sync_url = f"{SPRING_BOOT_URL}/api/courses/sync"
                response = client.post(sync_url)

            response.raise_for_status()
            courses = response.json()

            result = ["Available courses:"]
            for course in courses:
                result.append(
                    f"- ID: {course['canvasCourseId']}, "
                    f"Name: {course['name']}, "
                    f"Code: {course['courseCode']}"
                )

            return "\n".join(result)

    except Exception as e:
        return f"Error fetching courses: {str(e)}"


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
            response = client.get(url)

            if response.status_code == 200 and not response.json():
                sync_url = f"{SPRING_BOOT_URL}/api/policies/course/{course_id}/sync"
                response = client.post(sync_url)

            response.raise_for_status()
            policies = response.json()

            if not policies:
                return f"No policy information found for course {course_id}"

            result = [f"Found {len(policies)} policy document(s) for course {course_id}:\n"]
            for policy in policies:
                result.append(f"## {policy['title']}")
                result.append(f"Source: {policy['sourceType']}")
                # HTML 태그 간단히 정리
                content = policy['contentText'].replace('<p>', '').replace('</p>', '\n')
                content = content.replace('<h1>', '\n# ').replace('</h1>', '\n')
                content = content.replace('<h2>', '\n## ').replace('</h2>', '\n')
                result.append(content[:1000])  # 처음 1000자 (더 많은 정보)
                result.append("\n" + "-" * 50 + "\n")

            return "\n".join(result)

    except Exception as e:
        return f"Error fetching policy: {str(e)}"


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
            response = client.post(url)
            response.raise_for_status()
            policies = response.json()

            return f"Successfully synced {len(policies)} policy documents for course {course_id}"

    except Exception as e:
        return f"Error syncing policy: {str(e)}"
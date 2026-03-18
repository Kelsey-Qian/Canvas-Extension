/**
 * This file handles all Canvas requests.
 */

const CANVAS_URL = "https://wisc.instructure.com";

// fetch todo assignments
export async function fetchTodoAssignments(token) {
    const response = await fetch(`${CANVAS_URL}/api/v1/users/self/todo`, {
        headers: {
            Authorization: `Bearer ${token}`
        }
    });

    return await response.json();
}

// Map assignments in a list sorted by due date
export function parseAssignments(todoItems) {
    return todoItems
        .filter(item => item.type === "assignment")
        .map(item => ({
            title: item.assignment.name,
            dueDate: item.assignment.due_at,
            course: item.course.name,
            url: item.assignment.html_url
        }))
}

/**
 * This file handles all Canvas requests.
 */

const CANVAS_URL = "https://canvas.wisc.edu";

/**
 * Retrieves assignments from the Canvas API.
 * @param {*} token user generated Canvas developer toke
 * @returns 
 */
export async function fetchTodoAssignments(token) {
  try {
    const response = await fetch(`${CANVAS_URL}/api/v1/users/self/todo`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (err) {
    console.error("Error fetching Canvas To-Do:", err);
    return [];
  }
}


/**
 * Generate a list of assignments with all needed information, 
 * ordered by due date.
 * @param todoItems raw list of assignment data
 * @returns ordered list of assignments
 */
export function parseAssignments(todoItems) {
  return todoItems
    .filter(item => item.type === "assignment")
    .map(item => ({
      title: item.assignment.name,
      dueDate: item.assignment.due_at,
      course: item.course.name,
      url: item.assignment.html_url
    }));
}

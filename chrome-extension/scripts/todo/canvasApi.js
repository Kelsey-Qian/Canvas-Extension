const CANVAS_URL = "https://wisc.instructure.com";

/**
 * Fetch To-Do assignments from Canvas
 */
function fetchTodoAssignments(token) {
  return fetch(`${CANVAS_URL}/api/v1/users/self/todo`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
    .then(response => {
      if (!response.ok) throw new Error(`Canvas API error: ${response.status}`);
      return response.json();
    });
}

/**
 * Parse assignments into simple objects
 */
function parseAssignments(todoItems) {
  return todoItems
    .filter(item => item.type === "assignment")
    .map(item => ({
      title: item.assignment.name,
      dueDate: item.assignment.due_at,
      course: item.course.name,
      url: item.assignment.html_url
    }))
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
}

// Make the functions global so todo.js can access them
window.fetchTodoAssignments = fetchTodoAssignments;
window.parseAssignments = parseAssignments;
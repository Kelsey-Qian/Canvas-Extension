/**
 * Extracts a course code from a full course name
 */
function extractCourseCode(fullName) {
  if (!fullName) return "General";
  return fullName.split(/[:-]/)[0].trim();
}

/**
 * Parses To-Do items into a standardized format
 */
function parseAssignments(todoItems) {
  return todoItems
    .filter(item => item.type === "assignment" || item.type === "submitting")
    .map(item => ({
      canvasId: item.assignment?.id || item.id || null,
      title: item.assignment?.name || "Untitled",
      dueDate: item.assignment?.due_at ? new Date(item.assignment.due_at) : null,
      course: extractCourseCode(item.context_name || item.course?.name),
      url: item.assignment?.html_url || "#",
      status: "pending",
      completed: false,
      isUserTask: false
    }));
}

/**
 * Parses user-created tasks from the backend into the same shape as Canvas assignments
 */
function parseUserTasks(userTasks) {
  return userTasks.map(task => ({
    id: task.id,
    title: task.title,
    description: task.description || null,
    dueDate: task.due_date ? new Date(task.due_date.endsWith('Z') ? task.due_date : task.due_date + 'Z') : null,
    course: task.course || null,
    status: task.status || "pending",
    completed: task.status === "completed",
    sourceType: task.source_type || "custom",
    url: task.url || "#",
    isUserTask: true
  }));
}

/**
 * Helper to get the Monday of the week for any given date
 */
function getWeekStart(date) {
  const d = new Date(date);
  const day = d.getDay(); // Sunday is 0, Monday is 1, ..., Saturday is 6
  
  const diff = d.getDate() - (day === 0 ? 6 : day - 1);
  
  const monday = new Date(d.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  return monday;
}

/**
 * Groups assignments by day name.
 */
function groupAssignments(assignments) {
  const groups = {};

  // Sort assignments by time within the day
  const sorted = [...assignments].sort((a, b) => (a.dueDate || 0) - (b.dueDate || 0));

  sorted.forEach(item => {
    if (!item.dueDate) return;
    const dayName = item.dueDate.toLocaleDateString('en-US', { weekday: 'long' });

    if (!groups[dayName]) {
      groups[dayName] = [];
    }
    groups[dayName].push(item);
  });

  return groups;
}


/**
 * exporting javascript functions for testing
 */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseAssignments };
}
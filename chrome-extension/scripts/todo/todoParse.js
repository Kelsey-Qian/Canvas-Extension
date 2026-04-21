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
    dueDate: task.due_date ? new Date(task.due_date) : null,
    course: task.course || null,
    status: task.status || "pending",
    completed: task.status === "completed",
    sourceType: task.source_type || "custom",
    url: task.url || "#",
    isUserTask: true
  }));
}

/**
 * Groups assignments by due date and sort into "Today" and "This Week" categories
 */
function groupAssignments(assignments) {
  const groups = { today: [], week: {} };
  const now = new Date();
  const todayStr = now.toDateString();

  const sorted = [...assignments].sort((a, b) => a.dueDate - b.dueDate);

  sorted.forEach(item => {
    if (!item.dueDate) return;
    const dateStr = item.dueDate.toDateString();
    
    if (dateStr === todayStr) {
      groups.today.push(item);
    } else {
      const dayName = item.dueDate.toLocaleDateString('en-US', { weekday: 'long' });
      if (!groups.week[dayName]) groups.week[dayName] = [];
      groups.week[dayName].push(item);
    }
  });
  return groups;
}


/**
 * exporting javascript functions for testing
 */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {parseAssignments};
}
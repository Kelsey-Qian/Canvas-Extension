/**
 * todoPanel.js
 * Entry point — builds the sidebar shell and bootstraps the extension.
 *
 * Load order in manifest.json (scripts/todo/):
 *   1. todoStyles.js
 *   2. todoApi.js
 *   3. todoParse.js
 *   4. todoRender.js
 *   5. todoModal.js
 *   6. todoPanel.js   ← this file
 */

/* global injectModalStyles, getCanvasToken, fetchTodoAssignments, fetchUserTasks, parseAssignments, parseUserTasks, groupAssignments, openTaskModal, createDaySection, createAssignmentItem, updateProgressBar */

if (window.top === window.self) {
  window.addEventListener("load", () => {
    injectModalStyles();
    setTimeout(setupObserver, 100);
  });
}

let canvasTodoInjected = false;

/**
 * Fetches Canvas todos and user tasks in parallel, merges them, injects sidebar
 */
async function loadCanvasTodo() {
  if (canvasTodoInjected) return;

  const canvasToken = await getCanvasToken();
  if (!canvasToken) return;

  // Fetch saved preferences (theme, sidebarCollapsed) so the sidebar is
  // rendered in the state the user last left it in. Falls back to cached
  // defaults when the backend is unavailable.
  if (window.canvasExtPreferences) {
    await window.canvasExtPreferences.getPreferences();
  }

  const [todoItems, userTaskItems] = await Promise.all([
    fetchTodoAssignments(canvasToken),
    fetchUserTasks()
  ]);

  const canvasAssignments = Array.isArray(todoItems)     ? parseAssignments(todoItems)   : [];
  const userAssignments   = Array.isArray(userTaskItems) ? parseUserTasks(userTaskItems)  : [];
  const customUserAssignments = userAssignments.filter(task => task.sourceType === "custom");
  const canvasStatusByUrl = new Map(
    userAssignments
      .filter(task => task.sourceType === "canvas_external" && task.url)
      .map(task => [task.url, task])
  );

// Sync the assignment data from storage/state
canvasAssignments.forEach((assignment) => {
  const persistedTask = canvasStatusByUrl.get(assignment.url);
  if (!persistedTask) return;

  assignment.id = persistedTask.id;
  assignment.status = persistedTask.status;
  assignment.completed = persistedTask.completed;
});

// Build UI components
const itemTitle = document.createElement("a");
itemTitle.classList.add("canvas-exten-todo-item-title");
itemTitle.textContent = item.title;
itemTitle.href = item.url; 
itemTitle.style.textDecoration = "none"; 
itemTitle.style.color = "inherit";

const metaContainer = document.createElement("div");
metaContainer.classList.add("canvas-exten-todo-meta-container");

const itemCourse = document.createElement("div");
itemCourse.classList.add("canvas-exten-todo-item-course");
itemCourse.textContent = item.course;

const itemDue = document.createElement("div");
itemDue.classList.add("canvas-exten-todo-item-due");
const dateStr = item.dueDate.toLocaleDateString([], { month: 'short', day: 'numeric' });
const timeStr = item.dueDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
itemDue.textContent = `Due: ${dateStr} at ${timeStr}`;

metaContainer.append(itemCourse, itemDue);
textContainer.append(itemTitle, metaContainer);

const checkbox = document.createElement("input");
checkbox.type = "checkbox";
checkbox.classList.add("canvas-exten-todo-checkbox");

checkbox.addEventListener("change", (e) => {
  if (e.target.checked) {
    li.classList.add("checked");
  } else {
    li.classList.remove("checked");
  }
  updateProgressBar();
});

  injectCustomSidebar([...canvasAssignments, ...customUserAssignments]);
}

/**
 * Builds and prepends the sidebar widget into Canvas's #right-side column
 */
function injectCustomSidebar(assignments = []) {
  const rightSide = document.getElementById("right-side");
  if (!rightSide || document.getElementById("custom-canvas-todo")) return;

  // Hide native Canvas to-do elements
  const nativeHeader = rightSide.querySelector('.todo-list-header');
  const nativeList   = rightSide.querySelector('.right-side-list.to-do-list');
  if (nativeHeader) nativeHeader.style.display = 'none';
  if (nativeList)   nativeList.style.display   = 'none';

  const groups = groupAssignments(assignments);

  const prefs = window.canvasExtPreferences
    ? window.canvasExtPreferences.getCachedPreferences()
    : { theme: "light", sidebarCollapsed: false };

  const customWidget = document.createElement("div");
  customWidget.id = "custom-canvas-todo";
  customWidget.classList.add("canvas-exten-todo-widget");
  // Apply saved theme as a data attribute so styles can theme off of it.
  customWidget.dataset.theme = prefs.theme;

  // ── Banner ──
  const banner = document.createElement("div");
  banner.classList.add("canvas-exten-todo-banner");

  const bannerTitle = document.createElement("span");
  bannerTitle.classList.add("canvas-exten-todo-banner-title");
  bannerTitle.textContent = "To-Do List";
  // Clicking the title toggles the sidebar collapsed/expanded state and
  // persists it so the preference survives reloads.
  bannerTitle.style.cursor = "pointer";
  bannerTitle.addEventListener("click", () => {
    const nextCollapsed = !customWidget.classList.contains("canvas-exten-todo-collapsed");
    applySidebarCollapsed(customWidget, nextCollapsed);
    if (window.canvasExtPreferences) {
      window.canvasExtPreferences.updatePreferences({ sidebarCollapsed: nextCollapsed });
    }
  });

  const addBtn = document.createElement("button");
  addBtn.classList.add("canvas-exten-todo-add-btn");
  addBtn.title = "Add new task";
  addBtn.setAttribute("aria-label", "Add new task");
  addBtn.textContent = "+";
  addBtn.addEventListener("click", openTaskModal);  // openTaskModal handles createTaskModal internally

  banner.append(bannerTitle, addBtn);
  customWidget.appendChild(banner);

  // ── Content area ──
  const content = document.createElement("div");
  content.classList.add("canvas-exten-todo-content");

  if (assignments.length > 0) {
    content.appendChild(buildProgressBar(assignments.length));
  }

  content.appendChild(buildTodayBox(groups.today));

  const dayOrder = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  dayOrder.forEach(day => {
    if (groups.week[day]) content.appendChild(createDaySection(day, groups.week[day]));
  });

  customWidget.appendChild(content);
  rightSide.prepend(customWidget);
  updateProgressBar();
  applySidebarCollapsed(customWidget, prefs.sidebarCollapsed);
  canvasTodoInjected = true;
}

/**
 * Toggles the collapsed class and hides the content area so the sidebar
 * behaves like a collapsible panel.
 */
function applySidebarCollapsed(widget, collapsed) {
  const content = widget.querySelector(".canvas-exten-todo-content");
  if (!content) return;
  if (collapsed) {
    widget.classList.add("canvas-exten-todo-collapsed");
    content.style.display = "none";
  } else {
    widget.classList.remove("canvas-exten-todo-collapsed");
    content.style.display = "";
  }
}

/**
 * Builds the progress bar DOM block
 */
function buildProgressBar(totalCount) {
  const container = document.createElement("div");
  container.classList.add("canvas-exten-todo-progress-container");

  const progressTitle = document.createElement("div");
  progressTitle.classList.add("canvas-exten-todo-progress-title");
  progressTitle.textContent = "Weekly Progress";

  const trackWrapper = document.createElement("div");
  trackWrapper.classList.add("canvas-exten-todo-progress-track-wrapper");

  const progressTrack = document.createElement("div");
  progressTrack.classList.add("canvas-exten-todo-progress-track");

  const progressFill = document.createElement("div");
  progressFill.id = "canvas-todo-progress-fill";
  progressFill.classList.add("canvas-exten-todo-progress-fill");
  progressTrack.appendChild(progressFill);

  const progressPercent = document.createElement("div");
  progressPercent.id = "canvas-todo-progress-percent";
  progressPercent.classList.add("canvas-exten-todo-progress-percent");
  progressPercent.textContent = "0%";

  trackWrapper.append(progressTrack, progressPercent);

  const progressText = document.createElement("div");
  progressText.id = "canvas-todo-progress-text";
  progressText.classList.add("canvas-exten-todo-progress-text");
  progressText.textContent = `0 of ${totalCount} completed`;

  container.append(progressTitle, trackWrapper, progressText);
  return container;
}

/**
 * Builds the "Today" focus box DOM block
 */
function buildTodayBox(todayItems) {
  const focusBox = document.createElement("div");
  focusBox.classList.add("canvas-exten-todo-focus-box");

  const todayHeader = document.createElement("h2");
  todayHeader.classList.add("canvas-exten-todo-focus-header");
  todayHeader.textContent = "Today";
  focusBox.appendChild(todayHeader);

  if (todayItems.length === 0) {
    const empty = document.createElement("div");
    empty.classList.add("canvas-exten-todo-empty-state");
    empty.textContent = "All caught up for today! 🎉";
    focusBox.appendChild(empty);
  } else {
    const todayList = document.createElement("ul");
    todayList.classList.add("canvas-exten-todo-list");
    todayItems.forEach(item => todayList.appendChild(createAssignmentItem(item)));
    focusBox.appendChild(todayList);
  }

  return focusBox;
}

/**
 * Polls for #right-side to appear, then kicks off the load
 */
function setupObserver() {
  const tryInject = () => {
    const rightSide = document.getElementById("right-side");
    if (rightSide && !canvasTodoInjected) {
      loadCanvasTodo();
    } else if (!canvasTodoInjected) {
      setTimeout(tryInject, 300);
    }
  };
  tryInject();
}

/**
 * exporting javascript functions for testing
 */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseAssignments,
    createAssignmentItem,
    injectCustomSidebar,
    fetchTodoAssignments,
    getCanvasToken
  };
}
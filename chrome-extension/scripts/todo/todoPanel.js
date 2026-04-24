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

/* global injectModalStyles, getCanvasToken, fetchTodoAssignments, fetchUserTasks, parseAssignments, parseUserTasks, groupAssignments, getWeekStart, openTaskModal, createDaySection, createAssignmentItem, updateProgressBar */

if (window.top === window.self) {
  window.addEventListener("load", () => {
    injectModalStyles();
    setTimeout(setupObserver, 100);
  });
  window.addEventListener("message", handleChatUiRefreshMessage);
}

let canvasTodoInjected = false;
let canvasTodoRefreshTimer = null;
const CHAT_UI_REFRESH_MESSAGE_TYPE = "REFRESH_EXTENSION_UI";

let currentWeekOffset = 0; // 0 = current week, 1 = next week, etc.
let allAssignments = [];

/**
 * Fetches Canvas todos and user tasks in parallel and merges them into one list.
 */
async function fetchMergedAssignments() {
  const canvasToken = await getCanvasToken();
  if (!canvasToken) return null;

  if (!canvasTodoInjected && window.canvasExtPreferences) {
    await window.canvasExtPreferences.getPreferences();
  }

  const [todoItems, userTaskItems] = await Promise.all([
    fetchTodoAssignments(canvasToken),
    fetchUserTasks()
  ]);

  const canvasAssignments = Array.isArray(todoItems) ? parseAssignments(todoItems) : [];
  const userAssignments = Array.isArray(userTaskItems) ? parseUserTasks(userTaskItems) : [];
  const customUserAssignments = userAssignments.filter(task => task.sourceType === "custom");
  const canvasStatusByUrl = new Map(
    userAssignments
      .filter(task => task.sourceType === "canvas_external" && task.url)
      .map(task => [task.url, task])
  );

  canvasAssignments.forEach((assignment) => {
    const persistedTask = canvasStatusByUrl.get(assignment.url);
    if (!persistedTask) return;

    assignment.id = persistedTask.id;
    assignment.status = persistedTask.status;
    assignment.completed = persistedTask.completed;
  });

  return [...canvasAssignments, ...customUserAssignments];
}

/**
 * Fetches the latest todo data and updates the injected sidebar in place.
 */
async function refreshCanvasTodo() {
  const assignments = await fetchMergedAssignments();
  if (!Array.isArray(assignments)) {
    return;
  }

  if (!document.getElementById("custom-canvas-todo")) {
    injectCustomSidebar(assignments);
    return;
  }

  window.allAssignments = assignments;
  if (typeof renderWeeklyView === "function") {
    renderWeeklyView();
  }
}

/**
 * Fetches Canvas todos and user tasks in parallel, merges them, injects sidebar
 */
async function loadCanvasTodo() {
  if (canvasTodoInjected) return;
  await refreshCanvasTodo();
}

function scheduleCanvasTodoRefresh() {
  if (canvasTodoRefreshTimer !== null) {
    clearTimeout(canvasTodoRefreshTimer);
  }

  canvasTodoRefreshTimer = window.setTimeout(() => {
    canvasTodoRefreshTimer = null;
    void refreshCanvasTodo();
  }, 150);
}

function handleChatUiRefreshMessage(event) {
  if (!event?.data || event.data.type !== CHAT_UI_REFRESH_MESSAGE_TYPE) {
    return;
  }

  const targets = Array.isArray(event.data.targets) ? event.data.targets : [];
  if (targets.length > 0 && !targets.includes("todo")) {
    return;
  }

  scheduleCanvasTodoRefresh();
}

/**
 * Builds the sidebar shell and navigation controls
 */
function injectCustomSidebar(assignments = []) {
  const rightSide = document.getElementById("right-side");
  if (!rightSide || document.getElementById("custom-canvas-todo")) return;

  // Store assignments globally so the render function can access them when paging
  window.allAssignments = assignments;
  window.currentWeekOffset = 0; // 0 is this week, 1 is next week, etc.

  // Hide native Canvas elements
  const nativeHeader = rightSide.querySelector('.todo-list-header');
  const nativeList = rightSide.querySelector('.right-side-list.to-do-list');
  if (nativeHeader) nativeHeader.style.display = 'none';
  if (nativeList) nativeList.style.display = 'none';

  const prefs = window.canvasExtPreferences
    ? window.canvasExtPreferences.getCachedPreferences()
    : { theme: "light", sidebarCollapsed: false };

  const customWidget = document.createElement("div");
  customWidget.id = "custom-canvas-todo";
  customWidget.classList.add("canvas-exten-todo-widget");
  customWidget.dataset.theme = prefs.theme;

  // ── Banner (Title & Add Btn) ──
  const banner = document.createElement("div");
  banner.classList.add("canvas-exten-todo-banner");
  const bannerTitle = document.createElement("span");
  bannerTitle.classList.add("canvas-exten-todo-banner-title");
  bannerTitle.textContent = "To-Do List";
  bannerTitle.addEventListener("click", () => {
    const nextCollapsed = !customWidget.classList.contains("canvas-exten-todo-collapsed");
    applySidebarCollapsed(customWidget, nextCollapsed);
    if (window.canvasExtPreferences) {
      window.canvasExtPreferences.updatePreferences({ sidebarCollapsed: nextCollapsed });
    }
  });
  const addBtn = document.createElement("button");
  addBtn.classList.add("canvas-exten-todo-add-btn");
  addBtn.textContent = "+";
  addBtn.addEventListener("click", openTaskModal);
  banner.append(bannerTitle, addBtn);
  customWidget.appendChild(banner);

  // ── Navigation (New Section for Paging) ──
  const nav = document.createElement("div");
  nav.className = "canvas-exten-todo-nav";
  nav.style.display = "flex";
  nav.style.justifyContent = "space-between";
  nav.style.padding = "5px 10px";

  const prevBtn = document.createElement("button");
  prevBtn.textContent = "←";
  prevBtn.onclick = () => { window.currentWeekOffset--; renderWeeklyView(); };

  const weekDisplay = document.createElement("span");
  weekDisplay.id = "todo-week-display";
  weekDisplay.style.fontWeight = "bold";

  const nextBtn = document.createElement("button");
  nextBtn.textContent = "→";
  nextBtn.onclick = () => { window.currentWeekOffset++; renderWeeklyView(); };

  nav.append(prevBtn, weekDisplay, nextBtn);
  customWidget.appendChild(nav);

  // ── Content Area (Empty container to be filled by renderWeeklyView) ──
  const contentArea = document.createElement("div");
  contentArea.id = "canvas-todo-content-area";
  contentArea.classList.add("canvas-exten-todo-content");
  customWidget.appendChild(contentArea);

  rightSide.prepend(customWidget);

  // Initial Draw
  renderWeeklyView();

  applySidebarCollapsed(customWidget, prefs.sidebarCollapsed);
  canvasTodoInjected = true;
}

/**
 * Renders the assignments based on the current week offset with titled day sections
 */
function renderWeeklyView() {
  const contentArea = document.getElementById("canvas-todo-content-area");
  const weekDisplay = document.getElementById("todo-week-display");
  if (!contentArea) return;

  contentArea.innerHTML = "";

  // Calculate Date Range (Monday Start)
  const now = new Date();
  // Get the Monday of the current actual week
  const baseMonday = getWeekStart(now);

  // Apply the offset (currentWeekOffset * 7 days)
  const startOfWeek = new Date(baseMonday);
  startOfWeek.setDate(baseMonday.getDate() + (window.currentWeekOffset * 7));
  startOfWeek.setHours(0, 0, 0, 0);

  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 6);
  endOfWeek.setHours(23, 59, 59, 999);

  // Update Label
  if (weekDisplay) {
    weekDisplay.textContent = window.currentWeekOffset === 0 ? "This Week" :
      `${startOfWeek.toLocaleDateString([], { month: 'short', day: 'numeric' })} - ${endOfWeek.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  }

  // Sort ALL assignments globally by due date first
  const sortedAssignments = [...window.allAssignments].sort(
    (a, b) => (a.dueDate || 0) - (b.dueDate || 0)
  );

  // Then filter assignments to ONLY those in this specific week
  const thisWeekTasks = sortedAssignments.filter(task => {
    if (!task.dueDate) return false;
    const d = new Date(task.dueDate);
    return d >= startOfWeek && d <= endOfWeek;
  });

  // Progress Bar
  if (thisWeekTasks.length > 0) {
    contentArea.appendChild(buildProgressBar(thisWeekTasks.length));
  }

  // Today Focus Box (Only show if on the current actual week)
  if (window.currentWeekOffset === 0) {
    const todayStr = new Date().toDateString();
    const todayTasks = thisWeekTasks.filter(t => t.dueDate.toDateString() === todayStr);
    contentArea.appendChild(buildTodayBox(todayTasks));
  }

  // Titled Day Sections
  const groups = groupAssignments(thisWeekTasks);
  const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });

  // Render each day as a titled section
  DAY_ORDER.forEach(day => {
    if (groups[day] && groups[day].length > 0) {

      if (window.currentWeekOffset === 0 && day === todayName) return;

      const daySection = createDaySection(day, groups[day]);
      contentArea.appendChild(daySection);
    }
  });

  // Empty State
  if (thisWeekTasks.length === 0) {
    const empty = document.createElement("div");
    empty.className = "canvas-exten-todo-empty-state";
    empty.style.textAlign = "center";
    empty.style.marginTop = "20px";
    empty.textContent = "No assignments for this week. 🎉";
    contentArea.appendChild(empty);
  }

  updateProgressBar();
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

/**
 * Canvas To-Do Sidebar 
 */

if (window.top === window.self) {
  window.addEventListener("load", () => {
    setTimeout(() => {
      setupObserver();
    }, 100);
  });
}

let canvasTodoInjected = false;

/**
 * Fetches To-Do assignments from the Canvas API
 */
async function fetchTodoAssignments(token) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "fetchTodo", token }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to fetch:", chrome.runtime.lastError);
        resolve([]);
        return;
      }
      console.log("Raw Canvas response:", response.data); 
      resolve(response.data || []);
    });
  });
}

async function getCanvasToken() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "getCanvasToken" }, (response) => {
      if (chrome.runtime.lastError) {
        resolve(null);
        return;
      }
      resolve(response?.canvasToken || null);
    });
  });
}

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
      title: item.assignment?.name || "Untitled",
      dueDate: item.assignment?.due_at ? new Date(item.assignment.due_at) : null,
      course: extractCourseCode(item.context_name || item.course?.name),
      url: item.assignment?.html_url || "#"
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
 * Updates the progress bar based on completed tasks
 */
function updateProgressBar() {
  const total = document.querySelectorAll('#custom-canvas-todo input[type="checkbox"]').length;
  const completed = document.querySelectorAll('#custom-canvas-todo input[type="checkbox"]:checked').length;
  
  const fill = document.getElementById("canvas-todo-progress-fill");
  const text = document.getElementById("canvas-todo-progress-text");
  const percentText = document.getElementById("canvas-todo-progress-percent");
  
  if (fill && text) {
    const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
    fill.style.width = `${percentage}%`; // Still inline because it's a dynamic calculation
    text.textContent = `${completed} of ${total} completed`;
    if (percentText) percentText.textContent = `${percentage}%`;
  }
}

/**
 * Creates a DOM element for a single assignment item
 */
function createAssignmentItem(item) {
  const li = document.createElement("li");
  li.classList.add("canvas-exten-todo-item");

  const textContainer = document.createElement("div");
  textContainer.classList.add("canvas-exten-todo-text-container");

  const itemTitle = document.createElement("div");
  itemTitle.classList.add("canvas-exten-todo-item-title");
  itemTitle.textContent = item.title;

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

  li.append(textContainer, checkbox);
  return li;
}

/**
 * Creates a section for a specific day with its assignments
 */
function createDaySection(title, items) {
  const section = document.createElement("div");
  section.classList.add("canvas-exten-todo-day-section");

  const header = document.createElement("h3");
  header.classList.add("canvas-exten-todo-day-header");
  header.textContent = title;

  const ul = document.createElement("ul");
  ul.classList.add("canvas-exten-todo-list");

  items.forEach(item => ul.appendChild(createAssignmentItem(item)));

  section.append(header, ul);
  return section;
}

/**
 * Injects the custom todo sidebar into the page
 */
function injectCustomSidebar(assignments = []) {
  const rightSide = document.getElementById("right-side");
  if (!rightSide || document.getElementById("custom-canvas-todo")) return;

  const nativeHeader = rightSide.querySelector('.todo-list-header');
  const nativeList = rightSide.querySelector('.right-side-list.to-do-list');
  if (nativeHeader) nativeHeader.style.display = 'none';
  if (nativeList) nativeList.style.display = 'none';

  const groups = groupAssignments(assignments);

  const customWidget = document.createElement("div");
  customWidget.id = "custom-canvas-todo";
  customWidget.classList.add("canvas-exten-todo-widget");

  // Banner
  const banner = document.createElement("div");
  banner.classList.add("canvas-exten-todo-banner");

  const bannerTitle = document.createElement("span");
  bannerTitle.classList.add("canvas-exten-todo-banner-title");
  bannerTitle.textContent = "To-Do List";

  banner.append(bannerTitle);
  customWidget.appendChild(banner);

  // Content Area
  const content = document.createElement("div");
  content.classList.add("canvas-exten-todo-content");

  // Progress Bar Section
  const progressContainer = document.createElement("div");
  progressContainer.classList.add("canvas-exten-todo-progress-container");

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

  const progressPercentage = document.createElement("div");
  progressPercentage.id = "canvas-todo-progress-percent";
  progressPercentage.classList.add("canvas-exten-todo-progress-percent");
  progressPercentage.textContent = "0%";

  trackWrapper.append(progressTrack, progressPercentage);

  const progressText = document.createElement("div");
  progressText.id = "canvas-todo-progress-text";
  progressText.classList.add("canvas-exten-todo-progress-text");
  progressText.textContent = `0 of ${assignments.length} completed`;

  progressContainer.append(progressTitle, trackWrapper, progressText);
  
  if (assignments.length > 0) {
    content.appendChild(progressContainer);
  }

  // Today Focus Box
  const focusBox = document.createElement("div");
  focusBox.classList.add("canvas-exten-todo-focus-box");
  
  const todayHeader = document.createElement("h2");
  todayHeader.classList.add("canvas-exten-todo-focus-header");
  todayHeader.textContent = "Today";
  focusBox.appendChild(todayHeader);

  if (groups.today.length === 0) {
    const empty = document.createElement("div");
    empty.classList.add("canvas-exten-todo-empty-state");
    empty.textContent = "All caught up for today! 🎉";
    focusBox.appendChild(empty);
  } else {
    const todayList = document.createElement("ul");
    todayList.classList.add("canvas-exten-todo-list");
    groups.today.forEach(item => todayList.appendChild(createAssignmentItem(item)));
    focusBox.appendChild(todayList);
  }
  content.appendChild(focusBox);

  // Weekly Breakdown
  const dayOrder = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  dayOrder.forEach(day => {
    if (groups.week[day]) {
      content.appendChild(createDaySection(day, groups.week[day]));
    }
  });

  customWidget.appendChild(content);
  rightSide.prepend(customWidget);
  canvasTodoInjected = true;
}

/**
 * Loads the Canvas Todo items and injects the custom sidebar
 */
async function loadCanvasTodo() {
  if (canvasTodoInjected) return;
  const canvasToken = await getCanvasToken();
  if (!canvasToken) return;

  const todoItems = await fetchTodoAssignments(canvasToken);
  if (Array.isArray(todoItems)) {
    injectCustomSidebar(parseAssignments(todoItems));
  }
}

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
 *  exporting javascript functions for testing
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

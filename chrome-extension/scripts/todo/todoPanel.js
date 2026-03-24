/**
 * Canvas To-Do Sidebar. 
 * Requests list of assignments from canvas, displays them on the dashboard.
 */

// Only run in the top frame to avoid iframes
if (window.top === window.self) {
  // Wait until page loads
  window.addEventListener("load", () => {
    // Slight delay to ensure background service worker is ready
    setTimeout(() => {
      setupObserver();
    }, 100);
  });
} else {
  console.log("Skipping iframe, running only in top frame.");
}

// Global state to track if the Todo panel has been displayed
let canvasTodoInjected = false;

/**
 * Retrieves assignments from the Canvas API via background script (background.js)
 * @param {string} token Canvas API token
 * @returns {Promis<Array>} List of assignments
 */
async function fetchTodoAssignments(token) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "fetchTodo", token }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to fetch from background:", chrome.runtime.lastError);
        resolve([]);
        return;
      }
      console.log("Raw Canvas response:", response.data); 
      resolve(response.data || []);
    });
  });
}

/**
 * Retrieves the Canvas API token from background script.
 * @returns {Promise<string|null>} Token or null if not found
 */
async function getCanvasToken() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "getCanvasToken" }, (response) => {
      if (chrome.runtime.lastError) {
        console.warn("Message failed (retry later):", chrome.runtime.lastError);
        resolve(null);
        return;
      }
      resolve(response?.canvasToken || null);
    });
  });
}


/**
 * Generate a list of assignments with all needed information.
 * @param {Array} todoItems Raw assignment data
 * @returns {Array} Parsed assignments
 */
function parseAssignments(todoItems) {
  return todoItems
    .filter(item => item.type === "assignment" || item.type === "submitting")
    .map(item => ({
      title: item.assignment?.name || "Untitled",
      dueDate: item.assignment?.due_at || "",
      course: item.context_name || item.course?.name || "",
      url: item.assignment?.html_url || "#"
    }));
}

/**
 * Creates a single assignment item element with checkbox.
 * @param {Object} item Assignment object
 * @returns {HTMLElement} List item element
 */
function createAssignmentItem(item) {
   const li = document.createElement("li");
    li.style.display = "flex";
    li.style.alignItems = "center"; 
    li.style.marginBottom = "10px";
    li.style.padding = "10px";
    li.style.backgroundColor = "#f5f5f5";
    li.style.borderRadius = "4px";

    const textContainer = document.createElement("div");
    textContainer.style.flex = "1"; 
    textContainer.style.paddingRight = "15px";

    const itemTitle = document.createElement("div");
    itemTitle.textContent = item.title;
    itemTitle.style.fontWeight = "bold";
    itemTitle.style.color = "#007BFF"; 

    const itemCourse = document.createElement("div");
    itemCourse.textContent = item.course;
    itemCourse.style.fontSize = "12px";
    itemCourse.style.color = "#555";
    itemCourse.style.marginTop = "4px";

    const itemDue = document.createElement("div");
    itemDue.textContent = `Due: ${item.dueDate}`;
    itemDue.style.fontSize = "12px";
    itemDue.style.color = "#d12a2f"; 
    itemDue.style.marginTop = "2px";

    textContainer.append(itemTitle, itemCourse, itemDue);

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.style.cursor = "pointer";
    checkbox.style.width = "20px";
    checkbox.style.height = "20px";
    checkbox.addEventListener("change", (event) => {
      if (event.target.checked) {
        textContainer.style.textDecoration = "line-through";
        textContainer.style.opacity = "0.5";
      } else {
        textContainer.style.textDecoration = "none";
        textContainer.style.opacity = "1";
      }
    });

    li.append(textContainer, checkbox);
    return li;
}

/**
 * Injects a custom sidebar for the Canvas extension.
 */
function injectCustomSidebar(assignments = []) {
  // Find the right-side container where the native to-do list is located
  const rightSide = document.getElementById("right-side");
  if (!rightSide || document.getElementById("custom-canvas-todo")) return;

  // Hide native to do
  const nativeHeader = rightSide.querySelector('.todo-list-header');
  const nativeList = rightSide.querySelector('.right-side-list.to-do-list');
  if (nativeHeader) nativeHeader.style.display = 'none'; 
  if (nativeList) nativeList.style.display = 'none';

  // Create the custom widget container
  const customWidget = document.createElement("div");
  customWidget.id = "custom-canvas-todo";
  customWidget.style.backgroundColor = "#ff0000"; // Bright red for testing
  customWidget.style.border = "2px solid #000000";
  customWidget.style.borderRadius = "4px";
  customWidget.style.padding = "15px";
  customWidget.style.marginBottom = "20px";
  customWidget.style.boxShadow = "0 1px 4px rgba(0,0,0,0.1)";
  customWidget.style.color = "#000000"; // Ensure text is visible

  // Title
  const title = document.createElement("h2");
  title.textContent = "To-Do List";
  title.style.fontSize = "18px";
  title.style.borderBottom = "1px solid #e7ebee";
  title.style.paddingBottom = "10px";
  title.style.marginBottom = "15px";
  customWidget.appendChild(title);

  // Assignment list
  const ul = document.createElement("ul");
  ul.style.listStyle = "none";
  ul.style.padding = "0";
  ul.style.margin = "0";

  // Use placeholder if no assignments
  if (assignments.length === 0) {
    assignments = [
      { title: "No assignments found", course: "", dueDate: "" }
    ];
  }

  // For each assignment, create a list item
  assignments.forEach(item => ul.appendChild(createAssignmentItem(item)));
   
  customWidget.appendChild(ul);
  rightSide.prepend(customWidget);

  canvasTodoInjected = true; 
}

/**
 * Fetch and renders Canvas To-Do list.
 */
async function loadCanvasTodo() {
  if (canvasTodoInjected) return;

  const canvasToken = await getCanvasToken();
  if (!canvasToken) {
    injectCustomSidebar([{ title: "Please add your Canvas API token in the popup", course: "", dueDate: "" }]);
    return;
  }

  const todoItems = await fetchTodoAssignments(canvasToken);
  console.log("Raw Canvas response:", todoItems);

  if (!Array.isArray(todoItems)) {
    injectCustomSidebar([{ title: todoItems.message || "Error fetching assignments", course: "", dueDate: "" }]);
    return;
  }

  const assignments = parseAssignments(todoItems);
  injectCustomSidebar(assignments);
}

/**
 * Observes the right side container and injects the side bar once ready.
 */
function setupObserver() {
  const tryInject = () => {
    const rightSide = document.getElementById("right-side");
    if (rightSide && !canvasTodoInjected) {
      loadCanvasTodo();
    } else {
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
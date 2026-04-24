/**
 * todoRender.js
 * All DOM creation and live update functions.
 * Depends on: todoParse.js (createDaySection uses groupAssignments shape),
 *             todoApi.js (deleteUserTask, completeUserTask, incompleteUserTask, setCanvasTaskStatus)
 * Must be loaded after: todoApi.js, todoParse.js
 */

/* global completeUserTask, incompleteUserTask, deleteUserTask, setCanvasTaskStatus, openTaskModal, renderWeeklyView */

const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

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
 * Creates UI card for an assignment.
 */
function createAssignmentItem(item) {
  const li = document.createElement("li");
  li.classList.add("canvas-exten-todo-item");

  const textContainer = document.createElement("div");
  textContainer.classList.add("canvas-exten-todo-text-container");

  const itemTitle = document.createElement("a");
  itemTitle.classList.add("canvas-exten-todo-item-title");
  itemTitle.textContent = item.title;

  itemTitle.href = item.url || "#";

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

  if (item.isUserTask && item.sourceType === "custom") {
    const actions = document.createElement("div");
    actions.classList.add("canvas-exten-todo-actions");

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.classList.add("canvas-exten-todo-edit-btn");
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openTaskModal(item));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.classList.add("canvas-exten-todo-delete-btn");
    deleteBtn.setAttribute("aria-label", `Delete ${item.title}`);
    deleteBtn.textContent = "x";
    deleteBtn.addEventListener("click", async () => {
      if (!item.id) return;
      const confirmed = window.confirm("Delete this task?");
      if (!confirmed) return;

      deleteBtn.disabled = true;
      const deleted = await deleteUserTask(item.id);
      if (!deleted) {
        deleteBtn.disabled = false;
        return;
      }

      if (Array.isArray(window.allAssignments)) {
        window.allAssignments = window.allAssignments.filter(task => task.id !== item.id);
      }
      if (typeof renderWeeklyView === "function") {
        renderWeeklyView();
      } else {
        li.remove();
        updateProgressBar();
      }
    });

    actions.append(editBtn, deleteBtn);
    textContainer.appendChild(actions);
  }

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.classList.add("canvas-exten-todo-checkbox");

  if (item.completed) {
    checkbox.checked = true;
    li.classList.add("checked");
  }

  checkbox.addEventListener("change", async (e) => {
    const nextChecked = e.target.checked;

    checkbox.disabled = true;
    if (item.isUserTask && item.id) {
      if (nextChecked && !item.completed) {
        const completedTask = await completeUserTask(item.id);
        if (!completedTask) {
          checkbox.disabled = false;
          e.target.checked = false;
          li.classList.remove("checked");
          updateProgressBar();
          return;
        }
        item.completed = true;
        item.status = "completed";
      } else if (!nextChecked && item.completed) {
        const pendingTask = await incompleteUserTask(item.id);
        if (!pendingTask) {
          checkbox.disabled = false;
          e.target.checked = true;
          li.classList.add("checked");
          updateProgressBar();
          return;
        }
        item.completed = false;
        item.status = "pending";
      }
    } else if (!item.isUserTask) {
      if (!item.url || item.url === "#") {
        checkbox.disabled = false;
        item.completed = nextChecked;
        item.status = nextChecked ? "completed" : "pending";
        if (e.target.checked) {
          li.classList.add("checked");
        } else {
          li.classList.remove("checked");
        }
        updateProgressBar();
        return;
      }

      const persistedTask = await setCanvasTaskStatus({
        title: item.title,
        course: item.course,
        due_date: item.dueDate ? item.dueDate.toISOString() : null,
        url: item.url
      }, nextChecked);

      if (!persistedTask) {
        checkbox.disabled = false;
        e.target.checked = !nextChecked;
        if (e.target.checked) {
          li.classList.add("checked");
        } else {
          li.classList.remove("checked");
        }
        updateProgressBar();
        return;
      }

      item.id = persistedTask.id;
      item.status = persistedTask.status;
      item.completed = persistedTask.status === "completed";
    }
    checkbox.disabled = false;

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

  items.forEach(item => {
    ul.appendChild(createAssignmentItem(item));
  });

  section.append(header, ul);
  return section;
}


/**
 * Renders a newly saved task into the correct section of the live sidebar
 * without triggering a full re-render.
 */
function renderNewTaskInSidebar(item) {
  if (!item.dueDate) {
    const todayList = document.querySelector(".canvas-exten-todo-focus-box .canvas-exten-todo-list");
    if (todayList) todayList.appendChild(createAssignmentItem(item));
    updateProgressBar();
    return;
  }

  const isToday = item.dueDate.toDateString() === new Date().toDateString();

  if (isToday) {
    const emptyState = document.querySelector(".canvas-exten-todo-focus-box .canvas-exten-todo-empty-state");
    if (emptyState) {
      const focusBox = emptyState.closest(".canvas-exten-todo-focus-box");
      emptyState.remove();
      const ul = document.createElement("ul");
      ul.classList.add("canvas-exten-todo-list");
      focusBox.appendChild(ul);
    }
    const todayList = document.querySelector(".canvas-exten-todo-focus-box .canvas-exten-todo-list");
    if (todayList) todayList.appendChild(createAssignmentItem(item));
  } else {
    const dayName = item.dueDate.toLocaleDateString('en-US', { weekday: 'long' });
    let targetSection = null;

    document.querySelectorAll(".canvas-exten-todo-day-section").forEach(sec => {
      const h3 = sec.querySelector(".canvas-exten-todo-day-header");
      if (h3?.textContent === dayName) targetSection = sec;
    });

    if (targetSection) {
      const ul = targetSection.querySelector(".canvas-exten-todo-list");
      if (ul) ul.appendChild(createAssignmentItem(item));
    } else {
      const newSection = createDaySection(dayName, [item]);
      const content = document.querySelector("#custom-canvas-todo .canvas-exten-todo-content");

      if (content) {
        const newDayIndex = DAY_ORDER.indexOf(dayName);
        let inserted = false;

        content.querySelectorAll(".canvas-exten-todo-day-section").forEach(sec => {
          if (inserted) return;
          const h3 = sec.querySelector(".canvas-exten-todo-day-header");
          if (h3 && DAY_ORDER.indexOf(h3.textContent) > newDayIndex) {
            content.insertBefore(newSection, sec);
            inserted = true;
          }
        });

        if (!inserted) content.appendChild(newSection);
      }
    }
  }

  updateProgressBar();
}

/**
 * exporting javascript functions for testing
 */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createAssignmentItem };
}

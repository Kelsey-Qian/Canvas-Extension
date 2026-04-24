/**
 * todoModal.js
 * Builds and controls the "Add new task" form panel.
 * Renders inline inside #custom-canvas-todo (below the banner) to avoid
 * position:fixed issues in the Chrome extension content script context.
 *
 * Depends on: todoApi.js, todoParse.js, todoRender.js
 */

/* global saveUserTask, updateUserTask, renderNewTaskInSidebar, renderWeeklyView, parseUserTasks */

const taskModalState = {
  editingTaskId: null
};

/**
 * Builds the inline form panel and inserts it as the second child of the
 * sidebar widget (right after the banner). Safe to call multiple times.
 */
function createTaskModal() {
  if (document.getElementById("canvas-exten-task-modal-inline")) return;

  const widget = document.getElementById("custom-canvas-todo");
  if (!widget) return;

  const panel = document.createElement("div");
  panel.id = "canvas-exten-task-modal-inline";
  panel.classList.add("canvas-exten-modal-inline");

  // ── Header ──
  const header = document.createElement("div");
  header.classList.add("canvas-exten-modal-header");

  const title = document.createElement("span");
  title.id = "canvas-exten-task-modal-title";
  title.classList.add("canvas-exten-modal-title");
  title.textContent = "New task";

  const closeBtn = document.createElement("button");
  closeBtn.classList.add("canvas-exten-modal-close-btn");
  closeBtn.textContent = "×";
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.addEventListener("click", closeTaskModal);

  header.append(title, closeBtn);

  // ── Body ──
  const body = document.createElement("div");
  body.classList.add("canvas-exten-modal-body");

  body.appendChild(buildField({
    id: "canvas-exten-task-title",
    label: "Title",
    type: "input",
    inputType: "text",
    placeholder: "e.g. Review lecture notes",
    required: true
  }));

  body.appendChild(buildField({
    id: "canvas-exten-task-desc",
    label: "Description",
    optional: true,
    type: "textarea",
    placeholder: "Add any notes or details..."
  }));

  body.appendChild(buildField({
    id: "canvas-exten-task-course",
    label: "Course",
    optional: true,
    type: "input",
    inputType: "text",
    placeholder: "e.g. CS 506"
  }));

  // Date + time row
  const dateRow = document.createElement("div");
  dateRow.classList.add("canvas-exten-modal-field-row");
  dateRow.appendChild(buildField({
    id: "canvas-exten-task-date",
    label: "Due date",
    type: "input",
    inputType: "date"
  }));
  dateRow.appendChild(buildField({
    id: "canvas-exten-task-time",
    label: "Due time",
    optional: true,
    type: "input",
    inputType: "time"
  }));
  body.appendChild(dateRow);

  // Error area
  const errorMsg = document.createElement("div");
  errorMsg.id = "canvas-exten-task-error";
  errorMsg.classList.add("canvas-exten-modal-error");
  errorMsg.style.display = "none";
  body.appendChild(errorMsg);

  // ── Footer ──
  const footer = document.createElement("div");
  footer.classList.add("canvas-exten-modal-footer");

  const cancelBtn = document.createElement("button");
  cancelBtn.classList.add("canvas-exten-modal-btn");
  cancelBtn.textContent = "Cancel";
  cancelBtn.addEventListener("click", closeTaskModal);

  const submitBtn = document.createElement("button");
  submitBtn.id = "canvas-exten-task-submit";
  submitBtn.classList.add("canvas-exten-modal-btn", "canvas-exten-modal-btn--primary");
  submitBtn.textContent = "Add task";
  submitBtn.addEventListener("click", handleTaskSubmit);

  footer.append(cancelBtn, submitBtn);
  panel.append(header, body, footer);

  // Insert right after the banner (first child), before the content area
  const banner = widget.querySelector(".canvas-exten-todo-banner");
  if (banner && banner.nextSibling) {
    widget.insertBefore(panel, banner.nextSibling);
  } else {
    widget.appendChild(panel);
  }
}

/**
 * Helper — builds a labeled input or textarea wrapper
 */
function buildField({ id, label, optional, type, inputType, placeholder, required }) {
  const wrapper = document.createElement("div");
  wrapper.classList.add("canvas-exten-modal-field");

  const lbl = document.createElement("label");
  lbl.setAttribute("for", id);
  lbl.classList.add("canvas-exten-modal-label");
  lbl.textContent = label;

  if (optional) {
    const span = document.createElement("span");
    span.classList.add("canvas-exten-modal-optional");
    span.textContent = " (optional)";
    lbl.appendChild(span);
  }

  const input = type === "textarea"
    ? document.createElement("textarea")
    : document.createElement("input");

  input.id = id;
  if (type !== "textarea") input.type = inputType || "text";
  if (placeholder) input.placeholder = placeholder;
  if (required) input.required = true;
  input.classList.add(type === "textarea" ? "canvas-exten-modal-textarea" : "canvas-exten-modal-input");

  wrapper.append(lbl, input);
  return wrapper;
}

/**
 * Creates the panel if needed, then reveals it and resets all fields
 */
function openTaskModal(existingTask = null) {
  createTaskModal();

  const panel = document.getElementById("canvas-exten-task-modal-inline");
  if (!panel) return;

  const modalTitle = document.getElementById("canvas-exten-task-modal-title");
  const submitBtn = document.getElementById("canvas-exten-task-submit");
  const titleInput = document.getElementById("canvas-exten-task-title");
  const descInput = document.getElementById("canvas-exten-task-desc");
  const courseInput = document.getElementById("canvas-exten-task-course");
  const dateInput = document.getElementById("canvas-exten-task-date");
  const timeInput = document.getElementById("canvas-exten-task-time");

  const isEditing = Boolean(existingTask && existingTask.id);
  taskModalState.editingTaskId = isEditing ? existingTask.id : null;

  if (modalTitle) modalTitle.textContent = isEditing ? "Edit task" : "New task";
  if (submitBtn) submitBtn.textContent = isEditing ? "Save changes" : "Add task";

  if (titleInput) titleInput.value = existingTask?.title || "";
  if (descInput) descInput.value = existingTask?.description || "";
  if (courseInput) courseInput.value = existingTask?.course || "";
  if (dateInput) dateInput.value = isEditing ? formatDateForInput(existingTask?.dueDate) : "";
  if (timeInput) timeInput.value = isEditing ? formatTimeForInput(existingTask?.dueDate) : "";

  const errorMsg = document.getElementById("canvas-exten-task-error");
  if (errorMsg) errorMsg.style.display = "none";

  panel.classList.add("is-open");
  titleInput?.focus();
}

/**
 * Hides the inline form panel
 */
function closeTaskModal() {
  const panel = document.getElementById("canvas-exten-task-modal-inline");
  if (panel) panel.classList.remove("is-open");
  taskModalState.editingTaskId = null;
}

function formatDateForInput(dateValue) {
  if (!dateValue) return "";
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "";
  // Use local date parts so an evening-local due time doesn't roll into the
  // next UTC day (the time input below uses getHours/getMinutes in local too).
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTimeForInput(dateValue) {
  if (!dateValue) return "";
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/**
 * Validates the form, POSTs to the backend, then renders the new task in the sidebar
 */
async function handleTaskSubmit() {
  const titleInput   = document.getElementById("canvas-exten-task-title");
  const descInput    = document.getElementById("canvas-exten-task-desc");
  const courseInput  = document.getElementById("canvas-exten-task-course");
  const dateInput    = document.getElementById("canvas-exten-task-date");
  const timeInput    = document.getElementById("canvas-exten-task-time");
  const errorMsg     = document.getElementById("canvas-exten-task-error");
  const submitBtn    = document.getElementById("canvas-exten-task-submit");

  if (!titleInput.value.trim()) {
    errorMsg.textContent = "Please enter a task title.";
    errorMsg.style.display = "block";
    titleInput.focus();
    return;
  }

  let dueDate = null;
  if (dateInput.value) {
    const timeStr = timeInput.value || "23:59";
    dueDate = new Date(`${dateInput.value}T${timeStr}`);
  }

  const taskData = {
    title:       titleInput.value.trim(),
    description: descInput.value.trim() || null,
    course:      courseInput.value.trim() || null,
    due_date:    dueDate ? dueDate.toISOString() : null
  };

  submitBtn.disabled = true;
  submitBtn.textContent = "Saving...";

  const isEditing = Boolean(taskModalState.editingTaskId);
  const updateResult = isEditing
    ? await updateUserTask(taskModalState.editingTaskId, taskData)
    : null;
  const savedTask = isEditing ? updateResult?.data : await saveUserTask(taskData);

  submitBtn.disabled = false;
  submitBtn.textContent = isEditing ? "Save changes" : "Add task";

  if (!savedTask) {
    errorMsg.textContent = isEditing
      ? (updateResult?.error || "Failed to update task. Please try again.")
      : "Failed to save task. Please try again.";
    errorMsg.style.display = "block";
    return;
  }

  const parsedTask = parseUserTasks([savedTask])[0];
  if (Array.isArray(window.allAssignments)) {
    if (isEditing) {
      const idx = window.allAssignments.findIndex(task => task.id === parsedTask.id);
      if (idx >= 0) {
        window.allAssignments[idx] = { ...window.allAssignments[idx], ...parsedTask };
      } else {
        window.allAssignments.push(parsedTask);
      }
    } else {
      window.allAssignments.push(parsedTask);
    }
  }

  if (typeof renderWeeklyView === "function") {
    renderWeeklyView();
  } else if (!isEditing) {
    renderNewTaskInSidebar(parsedTask);
  }

  closeTaskModal();
}

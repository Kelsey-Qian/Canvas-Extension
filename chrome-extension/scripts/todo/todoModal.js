/**
 * todoModal.js
 * Builds and controls the "Add new task" form panel.
 * Renders inline inside #custom-canvas-todo (below the banner) to avoid
 * position:fixed issues in the Chrome extension content script context.
 *
 * Depends on: todoApi.js, todoParse.js, todoRender.js
 */

/* global fetchUserCourses, extractCourseCode, saveUserTask, renderNewTaskInSidebar, parseUserTasks */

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

  // Course dropdown
  const courseField = document.createElement("div");
  courseField.classList.add("canvas-exten-modal-field");

  const courseLabel = document.createElement("label");
  courseLabel.setAttribute("for", "canvas-exten-task-course");
  courseLabel.classList.add("canvas-exten-modal-label");
  courseLabel.innerHTML = 'Course <span class="canvas-exten-modal-optional">(optional)</span>';

  const courseSelect = document.createElement("select");
  courseSelect.id = "canvas-exten-task-course";
  courseSelect.classList.add("canvas-exten-modal-select");

  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = "No course";
  courseSelect.appendChild(defaultOpt);

  // Populate async — courses come from background.js fetchCourses handler
  fetchUserCourses().then(courses => {
    courses.forEach(course => {
      const opt = document.createElement("option");
      opt.value = extractCourseCode(course.name);
      opt.textContent = course.name;
      courseSelect.appendChild(opt);
    });
  }).catch(() => {
    // Silently fail — dropdown still works, just without course options
    console.warn("Canvas Todo: course list unavailable");
  });

  courseField.append(courseLabel, courseSelect);
  body.appendChild(courseField);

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
function openTaskModal() {
  createTaskModal();

  const panel = document.getElementById("canvas-exten-task-modal-inline");
  if (!panel) return;

  // Reset fields
  const fields = ["canvas-exten-task-title", "canvas-exten-task-desc",
                  "canvas-exten-task-course", "canvas-exten-task-date",
                  "canvas-exten-task-time"];
  fields.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });

  const errorMsg = document.getElementById("canvas-exten-task-error");
  if (errorMsg) errorMsg.style.display = "none";

  panel.classList.add("is-open");
  document.getElementById("canvas-exten-task-title")?.focus();
}

/**
 * Hides the inline form panel
 */
function closeTaskModal() {
  const panel = document.getElementById("canvas-exten-task-modal-inline");
  if (panel) panel.classList.remove("is-open");
}

/**
 * Validates the form, POSTs to the backend, then renders the new task in the sidebar
 */
async function handleTaskSubmit() {
  const titleInput   = document.getElementById("canvas-exten-task-title");
  const descInput    = document.getElementById("canvas-exten-task-desc");
  const courseSelect = document.getElementById("canvas-exten-task-course");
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
    course:      courseSelect.value || null,
    due_date:    dueDate ? dueDate.toISOString() : null
  };

  submitBtn.disabled = true;
  submitBtn.textContent = "Saving...";

  const savedTask = await saveUserTask(taskData);

  submitBtn.disabled = false;
  submitBtn.textContent = "Add task";

  if (!savedTask) {
    errorMsg.textContent = "Failed to save task. Please try again.";
    errorMsg.style.display = "block";
    return;
  }

  renderNewTaskInSidebar(parseUserTasks([savedTask])[0]);
  closeTaskModal();
}

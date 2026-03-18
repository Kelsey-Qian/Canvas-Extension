
function initTodoSidebar() {
  const todoHeader = document.querySelector("h2.todo-list-header");
  const todoList = document.querySelector("ul.right-side-list.to-do-list");

  if (!todoHeader || !todoList) {
    // Retry if elements aren’t loaded yet
    setTimeout(initTodoSidebar, 500);
    return;
  }

  // Style header
  todoHeader.textContent = "To-Do List";
  todoHeader.style.fontSize = "1.2em";
  todoHeader.style.fontWeight = "bold";
  todoHeader.style.marginBottom = "12px";

  todoList.innerHTML = "";

  // Helper to create a vertical assignment card with checkbox
  function createTodoItem(assignment) {
    const li = document.createElement("li");
    li.style.border = "1px solid #ccc";
    li.style.borderRadius = "6px";
    li.style.padding = "12px";
    li.style.marginBottom = "10px";
    li.style.display = "flex";
    li.style.justifyContent = "space-between"; // checkbox right
    li.style.alignItems = "center";
    li.style.backgroundColor = "#f9f9f9";

    // Left container for text
    const textContainer = document.createElement("div");
    textContainer.style.display = "flex";
    textContainer.style.flexDirection = "column";

    const assignmentName = document.createElement("strong");
    assignmentName.textContent = assignment.title;
    assignmentName.style.fontSize = "1.0em";
    textContainer.appendChild(assignmentName);

    const courseName = document.createElement("span");
    courseName.textContent = assignment.course;
    courseName.style.fontSize = "0.95em";
    courseName.style.color = "#555";
    textContainer.appendChild(courseName);

    const dueDate = document.createElement("span");
    dueDate.textContent = `Due: ${new Date(assignment.dueDate).toLocaleDateString()}`;
    dueDate.style.fontSize = "0.9em";
    dueDate.style.color = "#777";
    textContainer.appendChild(dueDate);

    li.appendChild(textContainer);

    // Right-side checkbox
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.style.marginLeft = "10px";

    // Strikethrough when checked
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        textContainer.style.textDecoration = "line-through";
        textContainer.style.color = "#aaa";
      } else {
        textContainer.style.textDecoration = "none";
        textContainer.style.color = "";
        assignmentName.style.color = "";
        courseName.style.color = "#555";
        dueDate.style.color = "#777";
      }
    });

    li.appendChild(checkbox);
    return li;
  }

  // Try to fetch real assignments if token is available, otherwise show placeholders
  if (typeof chrome?.storage?.sync !== "undefined") {
    chrome.storage.sync.get(["canvasToken"], ({ canvasToken }) => {
      if (!canvasToken) {
        // No token yet → show placeholders
        showPlaceholderAssignments();
        console.log("No Canvas API token found. Showing placeholder assignments.");
      } else {
        // Token exists → fetch real assignments
        window.fetchTodoAssignments(canvasToken)
          .then(todoItems => {
            const assignments = window.parseAssignments(todoItems);

            assignments.forEach(a => {
              console.log(
                `Title: ${a.title}, Course: ${a.course}, Due Date: ${new Date(a.dueDate).toLocaleString()}`
              );
            });

            todoList.innerHTML = "";
            assignments.forEach(a => todoList.appendChild(createTodoItem(a)));

            if (assignments.length === 0) {
              const li = document.createElement("li");
              li.textContent = "No assignments due.";
              todoList.appendChild(li);
            }
          })
          .catch(err => {
            console.error("Error fetching assignments:", err);
            todoList.innerHTML = "<li>Error loading assignments.</li>";
          });
      }
    });
  } else {
    // chrome.storage.sync not available → just show placeholders
    showPlaceholderAssignments();
  }

  // Placeholder assignments to show when no token is available
  function showPlaceholderAssignments() {
    const placeholderAssignments = [
      { title: "Placeholder Assignment 1", course: "Course A", dueDate: "2026-03-20", url: "#" },
      { title: "Placeholder Assignment 2", course: "Course B", dueDate: "2026-03-25", url: "#" },
      { title: "Placeholder Assignment 3", course: "Course C", dueDate: "2026-03-30", url: "#" }
    ];

    todoList.innerHTML = "";
    placeholderAssignments.forEach(a => todoList.appendChild(createTodoItem(a)));

    const note = document.createElement("li");
    note.style.fontStyle = "italic";
    note.textContent = "Real assignments will appear here once a Canvas API token is added.";
    todoList.appendChild(note);
  }
}

// Expose globally so content.js can call it
window.initTodoSidebar = initTodoSidebar;
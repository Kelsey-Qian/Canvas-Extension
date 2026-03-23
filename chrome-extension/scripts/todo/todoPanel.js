/**
 * Injects a custom sidebar for the Canvas extension.
 */
function injectCustomSidebar() {

  // Find the right-side container where the native to-do list is located
  const rightSide = document.getElementById("right-side");
  if (!rightSide) return;

  const nativeHeader = rightSide.querySelector('.todo-list-header');
  const nativeList = rightSide.querySelector('.right-side-list.to-do-list');

  if (nativeHeader) nativeHeader.style.display = 'none'; 
  if (nativeList) nativeList.style.display = 'none';

  if (document.getElementById("custom-canvas-todo")) {
    return;
  }

  // Create the custom widget container
  const customWidget = document.createElement("div");
  customWidget.id = "custom-canvas-todo";
  customWidget.style.backgroundColor = "#fff";
  customWidget.style.border = "1px solid #c7cdd1";
  customWidget.style.borderRadius = "4px";
  customWidget.style.padding = "15px";
  customWidget.style.marginBottom = "20px";
  customWidget.style.boxShadow = "0 1px 4px rgba(0,0,0,0.1)";

  // Title
  const title = document.createElement("h2");
  title.textContent = "To-Do List";
  title.style.fontSize = "18px";
  title.style.borderBottom = "1px solid #e7ebee";
  title.style.paddingBottom = "10px";
  title.style.marginBottom = "15px";
  customWidget.appendChild(title);

  // Placeholder assignments for testing
  const placeholderAssignments = [
    { title: "Project 19", course: "CS 506", dueDate: "Mar 20 at 11:59pm" },
    { title: "Read Chapter 4", course: "ENG 101", dueDate: "Mar 22 at 8:00am" },
    { title: "Math Quiz 3", course: "MATH 221", dueDate: "Mar 25 at 10:00pm" }
  ];

  // Create the list of assignments
  const ul = document.createElement("ul");
  ul.style.listStyleType = "none";
  ul.style.padding = "0";
  ul.style.margin = "0";

  // For each placeholder assignment, create a list item with a checkbox
  placeholderAssignments.forEach(item => {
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

    textContainer.appendChild(itemTitle);
    textContainer.appendChild(itemCourse);
    textContainer.appendChild(itemDue);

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

    li.appendChild(textContainer);
    li.appendChild(checkbox);
    ul.appendChild(li);
  });

  customWidget.appendChild(ul);
  rightSide.prepend(customWidget);
}

// Run the function when the page loads
window.addEventListener("load", () => {
  // Try to inject immediately
  injectCustomSidebar();

  // Set up the MutationObserver to watch for changes
  const observer = new MutationObserver((mutations) => {
    injectCustomSidebar();
  });

  // Start observing
  observer.observe(document.body, { 
    childList: true, 
    subtree: true 
  });
});
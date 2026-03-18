console.log("Canvas Extension content script loaded");

/* ---------------- Top Banner ---------------- */
window.addEventListener("load", () => {
  const header = document.getElementById("dashboard_header_container");
  if (header) {
    const banner = document.createElement("div");
    banner.id = "canvas-extension-banner";
    banner.textContent = "Canvas Extension Active";

    banner.style.backgroundColor = "#007BFF"; // blue
    banner.style.color = "white";
    banner.style.padding = "8px 15px";
    banner.style.fontWeight = "bold";
    banner.style.borderRadius = "4px";
    banner.style.marginBottom = "8px";
    banner.style.textAlign = "center";

    header.appendChild(banner);
  } else {
    console.log("Dashboard header not found");
  }

  // Initialize To-Do sidebar (placeholder or real assignments)
  if (window.initTodoSidebar) {
    window.initTodoSidebar(); // token handled inside todo.js
  } else {
    console.warn("initTodoSidebar not loaded yet");
  }
});
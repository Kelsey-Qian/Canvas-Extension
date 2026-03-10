console.log("Canvas Extension content script loaded");

// Top Banner 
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
});

// Function to insert the test button above Published Courses
function insertTestButton() {
  const publishedCoursesHeader = document.querySelector(
    "h2.ic-DashboardCard__box__header"
  );

  if (!publishedCoursesHeader) {
    // Header not found yet — try again in 500ms
    setTimeout(insertTestButton, 500);
    return;
  }

  // Create container for the button
  const container = document.createElement("div");
  container.id = "canvas-extension-container";

  container.style.background = "#f1f1f1";
  container.style.border = "1px solid #ccc";
  container.style.padding = "10px";
  container.style.borderRadius = "6px";
  container.style.margin = "10px 0";
  container.style.maxWidth = "300px";

  // Create the button 
  const button = document.createElement("button");
  button.id = "canvas-extension-test-button";
  button.textContent = "Run Test";
  button.style.cursor = "pointer";

  // Button click behavior 
  button.addEventListener("click", () => {
    let result = document.getElementById("canvas-extension-result");

    if (!result) {
      result = document.createElement("div");
      result.id = "canvas-extension-result";
      result.style.marginTop = "8px";
      container.appendChild(result);
    }

    result.textContent = "Test successful!";
  });

  container.appendChild(button);

  // Insert container above Published Courses header
  publishedCoursesHeader.insertAdjacentElement("beforebegin", container);
}

// Start polling
insertTestButton();
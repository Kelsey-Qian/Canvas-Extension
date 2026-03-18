import {fetchTodoAssignments, parseAssignments } from "canvasApi.js";

function loadDashboard() {
    chrome.storage.sync.get(["canvasToken"], async (result) => {
        if (!result.canvasToken) {
            document.getElementById("todo-list").innerText = 
                "Please add your Canvas API token in settings.";
                return;
        }

        const todoItems = await fetchTodoAssignments(result.canvasToken);

        const assignments = parseAssignments(todoItems);

        // For each course print out the title, course, and due date to console for testing
        assignments.forEach(a => {
            console.log(`Title: ${a.title}, Course: ${a.course}, Due Date: ${new Date(a.dueDate).toLocaleString()}`);
        });
    });
}

// Call loadDashboard when the page loads
document.addEventListener('DOMContentLoaded', loadDashboard);

/** This file contains all chrome.runtime.sendMessage calls needed
 * for the To-Do list feature.
 */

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

/**
 * Generates user assignment list to be used in to-do list drop down.
 * 
 * Results are cached so the dropdown list is only fetched once.
 */
async function fetchUserCourses() {
  if (window._cachedCourses) return window._cachedCourses;
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "fetchCourses" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to fetch courses:", chrome.runtime.lastError);
        resolve([]);
        return;
      }
      window._cachedCourses = response.data || [];
      resolve(window._cachedCourses);
    });
  });
}


/**
 * Fetches user-created tasks from the backend MySQL database.
 */
async function fetchUserTasks() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "fetchUserTasks" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to fetch user tasks:", chrome.runtime.lastError);
        resolve([]);
        return;
      }
      resolve(response.data || []);
    });
  });
}


/**
 * Sends a new user-created task to the backend for storage
 */
async function saveUserTask(taskData) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "createUserTask", task: taskData }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to save task:", chrome.runtime.lastError);
        resolve(null);
        return;
      }
      resolve(response.data || null);
    });
  });
}

async function deleteUserTask(taskId) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "deleteUserTask", taskId }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to delete task:", chrome.runtime.lastError);
        resolve(false);
        return;
      }
      resolve(true);
    });
  });
}

/**
 * exporting javascript functions for testing
 */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {fetchTodoAssignments};
}
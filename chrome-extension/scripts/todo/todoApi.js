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

/**
 * Updates a user-created task in the backend.
 */
async function updateUserTask(taskId, taskData) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "updateUserTask", taskId, task: taskData }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to update task:", chrome.runtime.lastError);
        resolve({ data: null, error: "Failed to update task." });
        return;
      }
      resolve({
        data: response?.data || null,
        error: response?.error || null
      });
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
      resolve(Boolean(response?.success));
    });
  });
}

/**
 * Marks a user-created task as completed in the backend.
 */
async function completeUserTask(taskId) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "completeUserTask", taskId }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to complete task:", chrome.runtime.lastError);
        resolve(null);
        return;
      }
      resolve(response?.data || null);
    });
  });
}

/**
 * Marks a user-created task as incomplete in the backend.
 */
async function incompleteUserTask(taskId) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "incompleteUserTask", taskId }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to mark task incomplete:", chrome.runtime.lastError);
        resolve(null);
        return;
      }
      resolve(response?.data || null);
    });
  });
}

/**
 * Persists completion state for a Canvas assignment task in backend.
 */
async function setCanvasTaskStatus(task, completed) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      { type: "setCanvasTaskStatus", task, completed },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error("Failed to persist canvas task status:", chrome.runtime.lastError);
          resolve(null);
          return;
        }
        resolve(response?.data || null);
      }
    );
  });
}

/**
 * exporting javascript functions for testing
 */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {fetchTodoAssignments};
}
// background.js

const TODO_API_BASE_URL = "http://localhost:8080";

function fetchWithCanvasToken(url, options = {}) {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.get(["canvasToken"], (result) => {
      const token = (result.canvasToken || "").trim();
      const headers = { ...(options.headers || {}) };
      if (token) {
        headers["X-Canvas-Token"] = token;
      }

      fetch(url, { ...options, headers }).then(resolve).catch(reject);
    });
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "fetchUserTasks") {
    fetchWithCanvasToken(`${TODO_API_BASE_URL}/api/todos`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to fetch todos: ${response.status}`);
        }

        const data = await response.json();
        const mappedTasks = Array.isArray(data)
          ? data.map((task) => ({
              id: task.id,
              title: task.title,
              description: task.details || null,
              course: task.courseName || null,
              due_date: task.dueAt || null,
              status: task.status || "pending",
              source_type: task.sourceType || "custom",
              url: task.sourceType === "canvas_external" ? (task.details || null) : null
            }))
          : [];

        sendResponse({ data: mappedTasks });
      })
      .catch((error) => {
        console.error("Error fetching user tasks:", error);
        sendResponse({ data: [] });
      });

    return true;
  }

  if (message.type === "createUserTask") {
    const task = message.task || {};
    const payload = {
      title: task.title,
      details: task.description || null,
      courseName: task.course || null,
      priority: "medium",
      dueAt: task.due_date || null,
      reminderEnabled: true
    };

    fetchWithCanvasToken(`${TODO_API_BASE_URL}/api/todos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to create todo: ${response.status}`);
        }

        const taskResponse = await response.json();
        sendResponse({
          data: {
            id: taskResponse.id,
            title: taskResponse.title,
            description: taskResponse.details || null,
            course: taskResponse.courseName || null,
            due_date: taskResponse.dueAt || null,
            status: taskResponse.status || "pending"
          }
        });
      })
      .catch((error) => {
        console.error("Error creating user task:", error);
        sendResponse({ data: null });
      });

    return true;
  }

  if (message.type === "updateUserTask") {
    const task = message.task || {};
    const payload = {
      title: task.title,
      details: task.description || null,
      courseName: task.course || null,
      priority: "medium",
      dueAt: task.due_date || null,
      reminderEnabled: true
    };

    fetchWithCanvasToken(`${TODO_API_BASE_URL}/api/todos/${message.taskId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(async (response) => {
        if (!response.ok) {
          let message = `Failed to update todo: ${response.status}`;
          try {
            const errorPayload = await response.json();
            if (errorPayload?.message) {
              message = errorPayload.message;
            }
          } catch (parseError) {
            // Ignore parse errors and fall back to status-based message.
          }
          throw new Error(message);
        }

        const taskResponse = await response.json();
        sendResponse({
          data: {
            id: taskResponse.id,
            title: taskResponse.title,
            description: taskResponse.details || null,
            course: taskResponse.courseName || null,
            due_date: taskResponse.dueAt || null,
            status: taskResponse.status || "pending",
            source_type: taskResponse.sourceType || "custom"
          }
        });
      })
      .catch((error) => {
        console.error("Error updating user task:", error);
        sendResponse({ data: null, error: error.message || "Failed to update task." });
      });

    return true;
  }

  if (message.type === "deleteUserTask") {
    fetchWithCanvasToken(`${TODO_API_BASE_URL}/api/todos/${message.taskId}`, {
      method: "DELETE"
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Failed to delete todo: ${response.status}`);
        }
        sendResponse({ success: true });
      })
      .catch((error) => {
        console.error("Error deleting user task:", error);
        sendResponse({ success: false });
      });

    return true;
  }

  if (message.type === "completeUserTask") {
    fetchWithCanvasToken(`${TODO_API_BASE_URL}/api/todos/${message.taskId}/complete`, {
      method: "PATCH"
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to complete todo: ${response.status}`);
        }

        const taskResponse = await response.json();
        sendResponse({
          data: {
            id: taskResponse.id,
            title: taskResponse.title,
            description: taskResponse.details || null,
            course: taskResponse.courseName || null,
            due_date: taskResponse.dueAt || null,
            status: taskResponse.status || "completed",
            source_type: taskResponse.sourceType || "custom",
            url: taskResponse.sourceType === "canvas_external" ? (taskResponse.details || null) : null
          }
        });
      })
      .catch((error) => {
        console.error("Error completing user task:", error);
        sendResponse({ data: null });
      });

    return true;
  }

  if (message.type === "setCanvasTaskStatus") {
    const task = message.task || {};
    const payload = {
      title: task.title || null,
      courseName: task.course || null,
      dueAt: task.due_date || null,
      url: task.url || null,
      completed: Boolean(message.completed)
    };

    fetchWithCanvasToken(`${TODO_API_BASE_URL}/api/todos/canvas-status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to persist canvas task status: ${response.status}`);
        }

        const taskResponse = await response.json();
        sendResponse({
          data: {
            id: taskResponse.id,
            title: taskResponse.title,
            description: taskResponse.details || null,
            course: taskResponse.courseName || null,
            due_date: taskResponse.dueAt || null,
            status: taskResponse.status || "pending",
            source_type: taskResponse.sourceType || "canvas_external",
            url: taskResponse.details || null
          }
        });
      })
      .catch((error) => {
        console.error("Error persisting canvas task status:", error);
        sendResponse({ data: null });
      });

    return true;
  }

  if (message.type === "incompleteUserTask") {
    fetchWithCanvasToken(`${TODO_API_BASE_URL}/api/todos/${message.taskId}/incomplete`, {
      method: "PATCH"
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to mark todo incomplete: ${response.status}`);
        }

        const taskResponse = await response.json();
        sendResponse({
          data: {
            id: taskResponse.id,
            title: taskResponse.title,
            description: taskResponse.details || null,
            course: taskResponse.courseName || null,
            due_date: taskResponse.dueAt || null,
            status: taskResponse.status || "pending"
          }
        });
      })
      .catch((error) => {
        console.error("Error marking user task incomplete:", error);
        sendResponse({ data: null });
      });

    return true;
  }

  if (message.type === "getCanvasToken") {
    chrome.storage.sync.get(["canvasToken"], (result) => {
      sendResponse({ canvasToken: result.canvasToken || null });
    });
    return true; // Keeps the message channel open for async response
  }

  if (message.type === "fetchTodo") {
    const token = message.token;
    const initialUrl = "https://canvas.wisc.edu/api/v1/users/self/todo?per_page=100";

    // Start the recursive fetching process
    fetchAllPages(initialUrl, token)
      .then(allData => {
        sendResponse({ data: allData });
      })
      .catch(err => {
        console.error("Error fetching all Canvas To-Dos:", err);
        sendResponse({ data: [] });
      });

    return true; // Required for async sendResponse
  }
});

/**
 * Recursively fetches all pages of data from the Canvas API
 */
async function fetchAllPages(url, token, accumulatedData = []) {
  try {
    const response = await fetch(url, {
      headers: { 
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json"
      }
    });

    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);

    const data = await response.json();
    const newAccumulatedData = [...accumulatedData, ...data];

    // Check the 'Link' header for a "next" page
    const linkHeader = response.headers.get("Link");
    const nextUrl = getNextPageUrl(linkHeader);

    if (nextUrl) {
      // If there's a next page, fetch it and continue accumulating
      return fetchAllPages(nextUrl, token, newAccumulatedData);
    } else {
      // No more pages, return the full list
      return newAccumulatedData;
    }
  } catch (error) {
    console.error("Fetch error:", error);
    return accumulatedData; // Return whatever we managed to get before the error
  }
}

/**
 * Helper to parse the Canvas 'Link' header and find the 'rel="next"' URL
 */
function getNextPageUrl(linkHeader) {
  if (!linkHeader) return null;

  // The header looks like: <url1>; rel="current", <url2>; rel="next", <url3>; rel="first"
  const links = linkHeader.split(",");
  const nextLink = links.find(link => link.includes('rel="next"'));

  if (nextLink) {
    const match = nextLink.match(/<(.*)>/);
    return match ? match[1] : null;
  }

  return null;
}
// background.js

const TODO_API_BASE_URL = "http://localhost:8080";
const PENDING_PIAZZA_DRAFT_KEY = "pendingPiazzaDraft";
const PIAZZA_DRAFT_TTL_MS = 15 * 60 * 1000;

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

function getRuntimeError() {
  return chrome.runtime.lastError ? new Error(chrome.runtime.lastError.message) : null;
}

function storageLocalGet(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(keys, (result) => {
      const runtimeError = getRuntimeError();
      if (runtimeError) {
        reject(runtimeError);
        return;
      }

      resolve(result);
    });
  });
}

function storageLocalSet(values) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(values, () => {
      const runtimeError = getRuntimeError();
      if (runtimeError) {
        reject(runtimeError);
        return;
      }

      resolve();
    });
  });
}

function storageLocalRemove(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.remove(keys, () => {
      const runtimeError = getRuntimeError();
      if (runtimeError) {
        reject(runtimeError);
        return;
      }

      resolve();
    });
  });
}

function sendMessageToTab(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      const runtimeError = getRuntimeError();
      if (runtimeError) {
        reject(runtimeError);
        return;
      }

      resolve(response);
    });
  });
}

function createTab(createProperties) {
  return new Promise((resolve, reject) => {
    chrome.tabs.create(createProperties, (tab) => {
      const runtimeError = getRuntimeError();
      if (runtimeError) {
        reject(runtimeError);
        return;
      }

      resolve(tab);
    });
  });
}

function updateTab(tabId, updateProperties) {
  return new Promise((resolve, reject) => {
    chrome.tabs.update(tabId, updateProperties, (tab) => {
      const runtimeError = getRuntimeError();
      if (runtimeError) {
        reject(runtimeError);
        return;
      }

      resolve(tab);
    });
  });
}

function removeTab(tabId) {
  return new Promise((resolve, reject) => {
    chrome.tabs.remove(tabId, () => {
      const runtimeError = getRuntimeError();
      if (runtimeError) {
        reject(runtimeError);
        return;
      }

      resolve();
    });
  });
}

function queryActiveTab() {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
      const runtimeError = getRuntimeError();
      if (runtimeError) {
        reject(runtimeError);
        return;
      }

      resolve(Array.isArray(tabs) ? tabs[0] || null : null);
    });
  });
}

function queryCanvasTabs() {
  return new Promise((resolve, reject) => {
    chrome.tabs.query(
      { url: ["https://*.instructure.com/*", "https://canvas.wisc.edu/*"] },
      (tabs) => {
        const runtimeError = getRuntimeError();
        if (runtimeError) {
          reject(runtimeError);
          return;
        }

        resolve(Array.isArray(tabs) ? tabs : []);
      }
    );
  });
}

function isValidHttpUrl(value) {
  if (!value || typeof value !== "string") {
    return false;
  }

  try {
    const parsedUrl = new URL(value);
    return parsedUrl.protocol === "https:" || parsedUrl.protocol === "http:";
  } catch (error) {
    return false;
  }
}

function normalizePiazzaUrl(value) {
  if (!isValidHttpUrl(value)) {
    return null;
  }

  const parsedUrl = new URL(value);
  parsedUrl.hash = "";
  return parsedUrl.href;
}

function resolveUrl(value, baseUrl = null) {
  if (!value || typeof value !== "string") {
    return null;
  }

  try {
    return new URL(value, baseUrl || undefined).href;
  } catch (error) {
    return null;
  }
}

function resolveCanvasUrl(value, baseUrl = null) {
  const resolvedUrl = resolveUrl(value, baseUrl);
  return isCanvasUrl(resolvedUrl) ? normalizePiazzaUrl(resolvedUrl) : null;
}

function getCanvasOriginFromUrl(value) {
  if (!isCanvasUrl(value)) {
    return null;
  }

  const parsedUrl = new URL(value);
  return `${parsedUrl.protocol}//${parsedUrl.host}`;
}

function isCanvasUrl(value) {
  if (!isValidHttpUrl(value)) {
    return false;
  }

  const hostname = new URL(value).hostname.toLowerCase();
  return hostname.includes("instructure.com") || hostname.includes("canvas");
}

function parseCanvasCourseIdFromUrl(value) {
  if (!isValidHttpUrl(value)) {
    return null;
  }

  const match = value.match(/\/courses\/(\d+)/i);
  if (!match) {
    return null;
  }

  const parsedCourseId = Number(match[1]);
  return Number.isFinite(parsedCourseId) ? parsedCourseId : null;
}

function isPiazzaDraftExpired(draft) {
  if (!draft?.createdAt) {
    return false;
  }

  const createdAt = new Date(draft.createdAt).getTime();
  return Number.isFinite(createdAt) && Date.now() - createdAt > PIAZZA_DRAFT_TTL_MS;
}

function sanitizePiazzaDraftPayload(draft, overrides = {}) {
  const title = typeof draft?.title === "string" ? draft.title.trim() : "";
  const body = typeof draft?.body === "string" ? draft.body.trim() : "";
  const courseName = typeof draft?.courseName === "string" ? draft.courseName.trim() : "";

  if (!title || !body) {
    throw new Error("The Piazza draft must include both a title and body.");
  }

  const sourcePageUrl = isValidHttpUrl(draft?.sourcePageUrl) ? draft.sourcePageUrl : null;
  const canvasCourseId = Number.isFinite(Number(draft?.canvasCourseId))
    ? Number(draft.canvasCourseId)
    : null;
  const piazzaCanvasUrl = resolveCanvasUrl(draft?.piazzaCanvasUrl, sourcePageUrl);

  return {
    id: overrides.id || draft?.id || `piazza-${Date.now()}`,
    title,
    body,
    courseName: courseName || null,
    canvasCourseId,
    piazzaCanvasUrl,
    sourcePageUrl,
    createdAt: overrides.createdAt || draft?.createdAt || new Date().toISOString(),
    targetTabId: overrides.targetTabId ?? draft?.targetTabId ?? null,
    requesterTabId: overrides.requesterTabId ?? draft?.requesterTabId ?? null,
    openedUrl: normalizePiazzaUrl(overrides.openedUrl || draft?.openedUrl) || null,
    resolutionSource: overrides.resolutionSource || draft?.resolutionSource || null,
    fillStatus: overrides.fillStatus || draft?.fillStatus || "pending",
    firstFilledAt: overrides.firstFilledAt || draft?.firstFilledAt || null,
    lastFilledAt: overrides.lastFilledAt || draft?.lastFilledAt || null,
    postedAt: overrides.postedAt || draft?.postedAt || null,
  };
}

async function getPendingPiazzaDraft() {
  const result = await storageLocalGet([PENDING_PIAZZA_DRAFT_KEY]);
  const draft = result[PENDING_PIAZZA_DRAFT_KEY] || null;

  if (!draft) {
    return null;
  }

  if (isPiazzaDraftExpired(draft)) {
    await storageLocalRemove(PENDING_PIAZZA_DRAFT_KEY);
    return null;
  }

  return draft;
}

async function savePendingPiazzaDraft(draft, overrides = {}) {
  const storedDraft = sanitizePiazzaDraftPayload(draft, overrides);
  await storageLocalSet({ [PENDING_PIAZZA_DRAFT_KEY]: storedDraft });
  return storedDraft;
}

async function clearPendingPiazzaDraft() {
  await storageLocalRemove(PENDING_PIAZZA_DRAFT_KEY);
}

async function clearPendingPiazzaDraftForTab(tabId) {
  if (!tabId) {
    return false;
  }

  const pendingDraft = await getPendingPiazzaDraft();
  if (!pendingDraft || pendingDraft.targetTabId !== tabId) {
    return false;
  }

  await clearPendingPiazzaDraft();
  return true;
}

async function getCanvasTabFromSender(sender) {
  if (sender?.tab?.id && isCanvasUrl(sender.tab.url || "")) {
    return sender.tab;
  }

  const activeTab = await queryActiveTab();
  if (activeTab?.id && isCanvasUrl(activeTab.url || "")) {
    return activeTab;
  }

  throw new Error("Could not determine the active Canvas tab.");
}

async function getCanvasOriginForDraft(sender, draft) {
  const senderOrigin = getCanvasOriginFromUrl(sender?.tab?.url || "");
  if (senderOrigin) {
    return senderOrigin;
  }

  const draftSourceOrigin = getCanvasOriginFromUrl(draft?.sourcePageUrl || "");
  if (draftSourceOrigin) {
    return draftSourceOrigin;
  }

  const canvasTabs = await queryCanvasTabs();
  const requestedCourseId = Number.isFinite(Number(draft?.canvasCourseId))
    ? Number(draft.canvasCourseId)
    : null;
  if (requestedCourseId) {
    const matchingCourseTab = canvasTabs.find(
      (tab) => parseCanvasCourseIdFromUrl(tab.url || "") === requestedCourseId
    );
    const matchingOrigin = getCanvasOriginFromUrl(matchingCourseTab?.url || "");
    if (matchingOrigin) {
      return matchingOrigin;
    }
  }

  const activeCanvasTab = canvasTabs.find((tab) => tab.active);
  const activeCanvasOrigin = getCanvasOriginFromUrl(activeCanvasTab?.url || "");
  if (activeCanvasOrigin) {
    return activeCanvasOrigin;
  }

  const activeTab = await queryActiveTab();
  const activeOrigin = getCanvasOriginFromUrl(activeTab?.url || "");
  if (activeOrigin) {
    return activeOrigin;
  }

  return "https://canvas.wisc.edu";
}

function buildCanvasCourseUrl(origin, canvasCourseId) {
  if (!origin || !canvasCourseId) {
    return null;
  }

  return `${origin.replace(/\/$/, "")}/courses/${canvasCourseId}`;
}

async function fetchCourseList(forceSync = false) {
  const response = await fetchWithCanvasToken(
    `${TODO_API_BASE_URL}/api/courses${forceSync ? "/sync" : ""}`,
    {
      method: forceSync ? "POST" : "GET",
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to load courses: ${response.status}`);
  }

  const payload = await response.json();
  return Array.isArray(payload) ? payload : [];
}

async function fetchCourseRecord(canvasCourseId, forceSync = false) {
  if (!canvasCourseId) {
    return null;
  }

  const courses = await fetchCourseList(forceSync);
  return (
    courses.find((course) => Number(course?.canvasCourseId) === Number(canvasCourseId)) || null
  );
}

async function resolvePiazzaLaunchUrl(sender, draft) {
  const canvasOrigin = await getCanvasOriginForDraft(sender, draft);
  const requestedCourseId = Number.isFinite(Number(draft?.canvasCourseId))
    ? Number(draft.canvasCourseId)
    : null;

  const directDraftUrl = resolveCanvasUrl(draft?.piazzaCanvasUrl, draft?.sourcePageUrl || canvasOrigin);
  if (directDraftUrl) {
    return {
      targetUrl: directDraftUrl,
      resolutionSource: "stored-piazza-tab",
    };
  }

  if (requestedCourseId) {
    const storedCourse = await fetchCourseRecord(requestedCourseId, false);
    const storedCourseUrl = resolveCanvasUrl(
      storedCourse?.piazzaCanvasUrl,
      canvasOrigin
    );
    if (storedCourseUrl) {
      return {
        targetUrl: storedCourseUrl,
        resolutionSource: "backend-piazza-tab",
      };
    }

    if (storedCourse?.piazzaEnabled === false) {
      throw new Error("This course does not have Piazza registered.");
    }

    const refreshedCourse = await fetchCourseRecord(requestedCourseId, true);
    const refreshedCourseUrl = resolveCanvasUrl(
      refreshedCourse?.piazzaCanvasUrl,
      canvasOrigin
    );
    if (refreshedCourseUrl) {
      return {
        targetUrl: refreshedCourseUrl,
        resolutionSource: "backend-piazza-tab-sync",
      };
    }

    if (refreshedCourse?.piazzaEnabled === false) {
      throw new Error("This course does not have Piazza registered.");
    }
  }

  const courseHomeUrl = buildCanvasCourseUrl(canvasOrigin, requestedCourseId);
  if (!courseHomeUrl) {
    throw new Error("Could not determine which Canvas course page to open for Piazza.");
  }

  return {
    targetUrl: normalizePiazzaUrl(courseHomeUrl),
    resolutionSource: "course-home",
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "selectPiazzaFolder") {
    fetchWithCanvasToken(`${TODO_API_BASE_URL}/api/chat/piazza/folder-selection`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message.payload || {}),
    })
      .then(async (response) => {
        const rawText = await response.text();
        let payload;

        try {
          payload = rawText ? JSON.parse(rawText) : {};
        } catch {
          payload = {};
        }

        if (!response.ok) {
          sendResponse({
            success: false,
            error:
              payload?.message ||
              payload?.error ||
              `Failed to select a Piazza folder: ${response.status}`,
          });
          return;
        }

        sendResponse({
          success: true,
          selectedIndex: Number.isInteger(payload?.selectedIndex) ? payload.selectedIndex : null,
          reason: typeof payload?.reason === "string" ? payload.reason : null,
          usedFallback: Boolean(payload?.usedFallback),
        });
      })
      .catch((error) => {
        console.error("Error selecting Piazza folder:", error);
        sendResponse({
          success: false,
          error:
            error instanceof Error
              ? error.message
              : "Failed to select a Piazza folder.",
        });
      });

    return true;
  }

  if (message.type === "openPiazzaDraft") {
    (async () => {
      try {
        const sanitizedDraft = sanitizePiazzaDraftPayload(message.draft || {}, {
          requesterTabId: sender?.tab?.id ?? null,
        });
        const { targetUrl, resolutionSource } = await resolvePiazzaLaunchUrl(
          sender,
          sanitizedDraft
        );

        const openedTab = await createTab({ url: targetUrl, active: true });
        await savePendingPiazzaDraft(sanitizedDraft, {
          targetTabId: openedTab.id || null,
          requesterTabId: sender?.tab?.id ?? null,
          openedUrl: targetUrl,
          resolutionSource,
        });

        sendResponse({
          success: true,
          openedUrl: targetUrl,
          usedCanvasWrapper: true,
          resolutionSource,
        });
      } catch (error) {
        console.error("Error opening Piazza draft:", error);
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : "Failed to open Piazza draft.",
        });
      }
    })();

    return true;
  }

  if (message.type === "piazzaCanvasUnavailable") {
    (async () => {
      try {
        const pendingDraft = await getPendingPiazzaDraft();
        const senderTabId = sender?.tab?.id;
        if (!pendingDraft || !senderTabId || pendingDraft.targetTabId !== senderTabId) {
          sendResponse({ success: false, ignored: true });
          return;
        }

        await clearPendingPiazzaDraft();
        await removeTab(senderTabId);

        if (pendingDraft.requesterTabId) {
          try {
            await updateTab(pendingDraft.requesterTabId, { active: true });
          } catch (focusError) {
            console.warn("Could not refocus the original Canvas tab.", focusError);
          }
        }

        sendResponse({ success: true });
      } catch (error) {
        console.error("Error handling unavailable Piazza course:", error);
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : "Failed to handle unavailable Piazza course.",
        });
      }
    })();

    return true;
  }

  if (message.type === "piazzaCanvasResolved") {
    (async () => {
      try {
        const directPiazzaUrl = normalizePiazzaUrl(message.directPiazzaUrl);
        if (!directPiazzaUrl) {
          throw new Error("Canvas resolved an invalid Piazza URL.");
        }

        const pendingDraft = await getPendingPiazzaDraft();
        if (!pendingDraft) {
          sendResponse({ success: false, ignored: true });
          return;
        }

        const senderTabId = sender?.tab?.id;
        if (!senderTabId) {
          throw new Error("Could not determine which tab should open Piazza.");
        }

        await updateTab(senderTabId, { url: directPiazzaUrl });
        await savePendingPiazzaDraft(pendingDraft, {
          targetTabId: senderTabId,
          openedUrl: directPiazzaUrl,
          resolutionSource: message.resolutionSource || "canvas-iframe",
        });

        sendResponse({ success: true, openedUrl: directPiazzaUrl });
      } catch (error) {
        console.error("Error redirecting Canvas wrapper to Piazza:", error);
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : "Failed to redirect Canvas wrapper.",
        });
      }
    })();

    return true;
  }

  if (message.type === "piazzaDraftFilled") {
    (async () => {
      try {
        const pendingDraft = await getPendingPiazzaDraft();
        const senderTabId = sender?.tab?.id;
        if (!pendingDraft || !senderTabId || pendingDraft.targetTabId !== senderTabId) {
          sendResponse({ success: false, ignored: true });
          return;
        }

        const now = new Date().toISOString();
        await savePendingPiazzaDraft(pendingDraft, {
          targetTabId: senderTabId,
          openedUrl: message.filledUrl || pendingDraft.openedUrl,
          fillStatus: "filled",
          firstFilledAt: pendingDraft.firstFilledAt || now,
          lastFilledAt: now,
        });
        sendResponse({ success: true });
      } catch (error) {
        console.error("Error clearing pending Piazza draft:", error);
        sendResponse({ success: false });
      }
    })();

    return true;
  }

  if (message.type === "piazzaDraftPosted") {
    (async () => {
      try {
        const pendingDraft = await getPendingPiazzaDraft();
        const senderTabId = sender?.tab?.id;
        if (!pendingDraft || !senderTabId || pendingDraft.targetTabId !== senderTabId) {
          sendResponse({ success: false, ignored: true });
          return;
        }

        await savePendingPiazzaDraft(pendingDraft, {
          postedAt: new Date().toISOString(),
        });
        await clearPendingPiazzaDraft();
        sendResponse({ success: true });
      } catch (error) {
        console.error("Error clearing posted Piazza draft:", error);
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : "Failed to clear posted Piazza draft.",
        });
      }
    })();

    return true;
  }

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

chrome.tabs.onRemoved.addListener((tabId) => {
  void clearPendingPiazzaDraftForTab(tabId).catch((error) => {
    console.error("Error clearing pending Piazza draft after tab close:", error);
  });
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

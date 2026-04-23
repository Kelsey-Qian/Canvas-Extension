/**
 * preferencesApi.js
 * Client module for GET /api/preferences and PATCH /api/preferences.
 *
 * Exposes a small shared API on window.canvasExtPreferences so content scripts
 * (chat-launcher, todoPanel, reminderBanner) and popup scripts can read the
 * current user's preferences on load and persist changes back to the backend.
 *
 * Follows the same fetch + localhost:8080 convention used by
 * scripts/reminder/reminderBanner.js and scripts/reminder/reminderSettings.js.
 */

(function preferencesApiBootstrap(globalScope) {
  const PREFERENCES_API_URL = "http://localhost:8080/api/preferences";
  const REQUEST_TIMEOUT_MS = 8000;

  // Cached copy of the most recently fetched preferences. Used as the base when
  // building PATCH payloads so callers only need to supply the field they are
  // changing. Defaults match the backend entity defaults in
  // backend/src/main/java/com/chatbot/entity/ExtensionPreference.java.
  let cachedPreferences = {
    theme: "light",
    sidebarCollapsed: false,
    chatExpanded: true,
    remindersEnabled: true,
    popupRemindersEnabled: true,
  };

  const listeners = new Set();

  function fetchWithTimeout(url, options) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    return fetch(url, { ...options, signal: controller.signal }).finally(() => {
      clearTimeout(timeoutId);
    });
  }

  function getCanvasToken() {
    return new Promise((resolve) => {
      if (typeof chrome === "undefined" || !chrome.storage?.sync) {
        resolve(null);
        return;
      }

      chrome.storage.sync.get(["canvasToken"], (result) => {
        const token = typeof result.canvasToken === "string" ? result.canvasToken.trim() : "";
        resolve(token || null);
      });
    });
  }

  async function buildHeaders() {
    const headers = { "Content-Type": "application/json" };
    const token = await getCanvasToken();
    if (token) {
      headers["X-Canvas-Token"] = token;
    }
    return headers;
  }

  function normalize(response) {
    return {
      theme: typeof response.theme === "string" ? response.theme : "light",
      sidebarCollapsed: Boolean(response.sidebarCollapsed),
      chatExpanded: Boolean(response.chatExpanded),
      remindersEnabled: Boolean(response.remindersEnabled),
      popupRemindersEnabled: Boolean(response.popupRemindersEnabled),
    };
  }

  function notifyListeners() {
    listeners.forEach((listener) => {
      try {
        listener({ ...cachedPreferences });
      } catch (error) {
        console.log("preferencesApi listener failed", error);
      }
    });
  }

  /**
   * Fetches the current user's preferences from the backend and updates the
   * cached copy. Callers should await this on extension load before applying
   * preference-dependent UI state.
   *
   * @returns {Promise<Object>} Resolves with the normalized preference object.
   */
  async function getPreferences() {
    try {
      const headers = await buildHeaders();
      const response = await fetchWithTimeout(PREFERENCES_API_URL, {
        headers,
      });
      if (!response.ok) {
        throw new Error(`GET /api/preferences failed with HTTP ${response.status}`);
      }
      const body = await response.json();
      cachedPreferences = normalize(body);
      notifyListeners();
      return { ...cachedPreferences };
    } catch (error) {
      console.log("preferencesApi getPreferences failed; using cached defaults.", error);
      return { ...cachedPreferences };
    }
  }

  /**
   * Sends a PATCH request with the merged preference payload. The backend PATCH
   * handler expects all fields, so the provided updates are merged onto the
   * cached copy before the request is sent.
   *
   * @param {Partial<Object>} updates - Fields to change.
   * @returns {Promise<Object>} Resolves with the latest preference object.
   */
  async function updatePreferences(updates) {
    const merged = normalize({ ...cachedPreferences, ...updates });
    try {
      const headers = await buildHeaders();
      const response = await fetchWithTimeout(PREFERENCES_API_URL, {
        method: "PATCH",
        headers,
        body: JSON.stringify(merged),
      });
      if (!response.ok) {
        throw new Error(`PATCH /api/preferences failed with HTTP ${response.status}`);
      }
      const body = await response.json();
      cachedPreferences = normalize(body);
      notifyListeners();
      return { ...cachedPreferences };
    } catch (error) {
      console.log("preferencesApi updatePreferences failed.", error);
      return { ...cachedPreferences };
    }
  }

  function getCachedPreferences() {
    return { ...cachedPreferences };
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  globalScope.canvasExtPreferences = {
    getPreferences,
    updatePreferences,
    getCachedPreferences,
    subscribe,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = globalScope.canvasExtPreferences;
  }
})(typeof window !== "undefined" ? window : globalThis);

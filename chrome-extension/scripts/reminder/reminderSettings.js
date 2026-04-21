// Reminder settings panel — Yeongseok Lim (ylim76).
// This file is intentionally isolated from teammate-owned dashboard code.
// It wires the reminder interval selector added to dashboard.html (marked with
// ylim76 comments) to the reminder rule API exposed by the Spring Boot backend.
//
// All functions are scoped inside an IIFE so they do not collide with
// variables or functions declared in the teammate-owned dashboard.js that is
// loaded on the same page.
(function reminderSettingsBootstrap() {

  const REMINDER_API_BASE = "http://localhost:8080";

  // ---------------------------------------------------------------------------
  // Token helper
  // ---------------------------------------------------------------------------

  /**
   * Reads the saved Canvas token from extension storage without duplicating
   * the storage key used by the teammate-owned token-entry flow.
   *
   * @returns {Promise<string|null>} Resolves with the saved token or null.
   */
  function getCanvasToken() {
    return new Promise((resolve) => {
      chrome.storage.sync.get(["canvasToken"], (result) => {
        resolve(result.canvasToken || null);
      });
    });
  }

  /**
   * Builds request headers for reminder API calls, forwarding the shared
   * Canvas token in X-Canvas-Token when one is available.
   *
   * @returns {Promise<Record<string, string>>} Resolves with request headers.
   */
  async function buildHeaders() {
    const token = await getCanvasToken();
    const headers = { "Content-Type": "application/json" };
    if (token) {
      headers["X-Canvas-Token"] = token;
    }
    return headers;
  }

  // ---------------------------------------------------------------------------
  // Rule load / save
  // ---------------------------------------------------------------------------

  /**
   * Loads the current popup reminder rule from the backend and sets the
   * interval selector to the saved offset value.
   *
   * The rule id is stored in a data attribute on the select element so the
   * save handler can reference it without an additional network request.
   * When no rule exists the backend seeds a default 30-minute rule and returns
   * it, so the selector always has a value after this call.
   */
  async function loadReminderRule() {
    const intervalSelect = document.getElementById("ylim76-intervalSelect");
    if (!intervalSelect) {
      return;
    }

    try {
      const headers = await buildHeaders();
      const response = await fetch(`${REMINDER_API_BASE}/api/reminders/rules`, { headers });
      if (!response.ok) {
        return;
      }

      const rule = await response.json();
      intervalSelect.dataset.ruleId = rule.id;
      intervalSelect.value = String(rule.offsetMinutes);

      // Fall back to the first available option when the stored offset does not
      // match any option value (e.g. a value set directly in the database).
      if (intervalSelect.value !== String(rule.offsetMinutes)) {
        intervalSelect.selectedIndex = 0;
      }
    } catch (error) {
      console.log("Reminder settings: could not load rule.", error);
    }
  }

  /**
   * Sends the currently selected interval to the backend PATCH endpoint and
   * shows brief confirmation text in the status element.
   *
   * The button is not present on this form; the save is triggered by the
   * change event on the select element so the student sees immediate feedback.
   */
  async function saveReminderRule() {
    const intervalSelect = document.getElementById("ylim76-intervalSelect");
    const reminderStatus = document.getElementById("ylim76-reminderStatus");
    if (!intervalSelect || !intervalSelect.dataset.ruleId) {
      return;
    }

    const offsetMinutes = parseInt(intervalSelect.value, 10);

    try {
      const headers = await buildHeaders();
      const response = await fetch(
        `${REMINDER_API_BASE}/api/reminders/rules/${intervalSelect.dataset.ruleId}`,
        {
          method: "PATCH",
          headers,
          body: JSON.stringify({ offsetMinutes }),
        }
      );

      if (!response.ok) {
        if (reminderStatus) {
          reminderStatus.innerText = "Could not save reminder setting.";
        }
        return;
      }

      if (reminderStatus) {
        reminderStatus.innerText = "Reminder setting saved!";
        setTimeout(() => { reminderStatus.innerText = ""; }, 2000);
      }
    } catch (error) {
      console.log("Reminder settings: could not save rule.", error);
      if (reminderStatus) {
        reminderStatus.innerText = "Could not save reminder setting.";
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Bootstrap
  // ---------------------------------------------------------------------------

  const intervalSelect = document.getElementById("ylim76-intervalSelect");
  if (intervalSelect) {
    intervalSelect.addEventListener("change", saveReminderRule);
  }

  loadReminderRule();
})();

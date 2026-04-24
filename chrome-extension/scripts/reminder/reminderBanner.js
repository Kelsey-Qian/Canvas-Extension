// Reminder banner feature - Yeongseok Lim.
// This file is intentionally isolated from teammate-owned to-do sidebar code.
// All identifiers are namespaced to ylim76 to prevent collisions with other
// content scripts loaded on the same Canvas page.
(function reminderBannerBootstrap() {

  /**
   * Base URL of the Spring Boot backend that serves reminder data.
   * Must match the host permission declared in manifest.json so the extension
   * is allowed to contact this origin from within a Canvas page.
   */
  const REMINDER_API_BASE_URL = "http://localhost:8080";

  /**
   * ID attribute applied to the injected banner element.
   * Namespaced to ylim76 to prevent DOM collisions with teammate-owned elements
   * such as the to-do sidebar injected by todoPanel.js.
   */
  const BANNER_ID = "ylim76-reminder-banner";

  /**
   * ID attribute applied to the injected stylesheet element.
   * Namespaced to ylim76 so reminder styles do not interfere with teammate-owned
   * CSS or the native Canvas stylesheet.
   */
  const STYLE_ID = "ylim76-reminder-banner-style";

  /**
   * How often the active reminder list is refreshed while the Canvas tab is
   * visible. Five minutes provides a reasonable balance between keeping the
   * banner current and avoiding unnecessary load on the backend.
   */
  const POLL_INTERVAL_MS = 5 * 60 * 1000;

  /**
   * Maximum milliseconds to wait for a single backend response before aborting.
   * Capping the wait time ensures the Canvas page stays fully interactive even
   * when the backend is slow to respond or temporarily unavailable.
   */
  const REQUEST_TIMEOUT_MS = 8000;
  const CHAT_UI_REFRESH_MESSAGE_TYPE = "REFRESH_EXTENSION_UI";
  const IMMEDIATE_REMINDER_OFFSET_MINUTES = -1;
  const REMINDER_SETTINGS_STORAGE_KEYS = {
    mode: "ylim76ReminderMode",
    customHours: "ylim76ReminderCustomHours",
    customMinutes: "ylim76ReminderCustomMinutes",
    dueWindowDays: "ylim76ReminderDueWindowDays",
  };
  const DEFAULT_DUE_WINDOW_DAYS = 0;
  const ONBOARDING_OVERLAY_ID = "canvas-extension-onboarding-overlay";
  const ONBOARDING_STATUS_ID = "ce-onboard-status";
  const ONBOARDING_SUBMIT_ID = "ce-onboard-submit";
  const ONBOARDING_TOKEN_ID = "ce-onboard-token";
  const ONBOARDING_INTERVAL_ID = "ce-onboard-interval";
  const ONBOARDING_DONE_KEY = "canvasExtensionOnboardingDone";
  const ONBOARDING_TOGGLE_ID = "ylim76-onboard-reminders-enabled";
  const ONBOARDING_TOGGLE_SECTION_ID = "ylim76-onboard-reminder-toggle-section";
  const ONBOARDING_CUSTOM_ROW_ID = "ylim76-onboard-custom-offset-row";
  const ONBOARDING_CUSTOM_HOURS_ID = "ylim76-onboard-custom-hours";
  const ONBOARDING_CUSTOM_MINUTES_ID = "ylim76-onboard-custom-minutes";
  const ONBOARDING_DUE_WINDOW_ID = "ylim76-onboard-due-window-days";

  /**
   * Handle returned by setInterval so the polling loop can be cancelled.
   * Null when polling is not currently active.
   *
   * @type {number|null}
   */
  let pollingTimer = null;
  let chatRefreshTimer = null;
  let onboardingObserver = null;

  // ---------------------------------------------------------------------------
  // Network helpers
  // ---------------------------------------------------------------------------

  /**
   * Wraps the Fetch API with an AbortController-based timeout so requests that
   * exceed REQUEST_TIMEOUT_MS are automatically cancelled.
   *
   * The AbortController signal is attached to the fetch options so that the
   * browser cancels the in-flight request rather than just ignoring the
   * response. The timeout is always cleared in the finally block regardless of
   * whether the request succeeds, fails, or times out.
   *
   * @param {string} url - Fully qualified request URL.
   * @param {RequestInit} [options] - Optional fetch init options (method, headers, etc.).
   * @returns {Promise<Response>} Resolves with the fetch Response on success.
   */
  function fetchWithTimeout(url, options) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    return fetch(url, { ...options, signal: controller.signal }).finally(() => {
      clearTimeout(timeoutId);
    });
  }

  // ---------------------------------------------------------------------------
  // Data utilities
  // ---------------------------------------------------------------------------

  /**
   * Converts an ISO-8601 date-time string to a numeric timestamp for sorting.
   *
   * Returns positive infinity when the value is absent or cannot be parsed so
   * reminder items without a due date sort to the end of the list and are never
   * shown before items with a known deadline.
   *
   * @param {string|null|undefined} value - ISO-8601 date-time string to convert.
   * @returns {number} Milliseconds since epoch, or positive infinity as fallback.
   */
  function parseTime(value) {
    if (!value) {
      return Number.POSITIVE_INFINITY;
    }

    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
  }

  /**
   * Picks the single highest-priority reminder from a non-empty array.
   *
   * Reminders are ordered by ascending due date first. When two reminders share
   * the same due date they are ordered by ascending scheduled time so the one
   * that was meant to appear earliest is selected. Only one banner is rendered
   * at a time to avoid cluttering the Canvas page and overlapping the
   * teammate-owned to-do sidebar injected by todoPanel.js.
   *
   * @param {Object[]} reminders - Non-empty reminder array from the backend.
   * @returns {Object} The reminder with the highest display priority.
   */
  function selectReminder(reminders) {
    return [...reminders].sort((left, right) => {
      const dueDifference = parseTime(left.dueAt) - parseTime(right.dueAt);
      if (dueDifference !== 0) {
        return dueDifference;
      }

      return parseTime(left.scheduledFor) - parseTime(right.scheduledFor);
    })[0];
  }

  /**
   * Formats an ISO-8601 date-time string into a short human-readable string
   * using the browser locale (e.g. "Mar 24, 11:00 PM").
   *
   * Returns "No due date" when the value is absent and returns the original
   * string unchanged when it cannot be parsed as a valid date, so the banner
   * always has something meaningful to display.
   *
   * @param {string|null|undefined} value - ISO-8601 date-time string.
   * @returns {string} Formatted date-time string or a descriptive fallback.
   */
  function formatDateTime(value) {
    if (!value) {
      return "No due date";
    }

    // Backend serializes LocalDateTime as a naive UTC wall-clock string.
    // Force UTC interpretation so toLocaleString renders the user's local zone.
    const normalized = typeof value === "string" && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(value)
      ? `${value}Z`
      : value;
    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) {
      return value;
    }

    return parsed.toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  }

  // ---------------------------------------------------------------------------
  // DOM helpers
  // ---------------------------------------------------------------------------

  /**
   * Injects the reminder banner stylesheet into the document head on the first
   * call. Subsequent calls are no-ops because the element is identified by
   * STYLE_ID and the guard at the top of the function prevents a second
   * insertion. Styles are self-contained in this module so no teammate-owned
   * CSS files need to be modified for the reminder notification feature.
   */
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) {
      return;
    }

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${BANNER_ID} {
        position: fixed;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 2147483647;
        width: min(320px, calc(100vw - 32px));
        background: #ffffff;
        color: #182230;
        border: 1px solid #d0d7de;
        border-radius: 12px;
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.18);
        padding: 14px 16px;
        font-family: Arial, sans-serif;
      }

      #${BANNER_ID} .ylim76-reminder-label {
        margin: 0 0 6px;
        font-size: 12px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #9a3412;
      }

      #${BANNER_ID} .ylim76-reminder-title {
        margin: 0 0 8px;
        font-size: 16px;
        font-weight: 700;
        line-height: 1.3;
      }

      #${BANNER_ID} .ylim76-reminder-meta {
        margin: 0 0 4px;
        font-size: 13px;
        color: #475467;
      }

      #${BANNER_ID} .ylim76-reminder-actions {
        display: flex;
        justify-content: flex-end;
        margin-top: 12px;
      }

      #${BANNER_ID} .ylim76-reminder-dismiss {
        border: 0;
        border-radius: 8px;
        padding: 8px 12px;
        background: #b42318;
        color: #ffffff;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
      }

      #${BANNER_ID} .ylim76-reminder-dismiss:disabled {
        opacity: 0.65;
        cursor: wait;
      }
    `;
    document.head.appendChild(style);
  }

  /**
   * Removes the reminder banner element from the page if it is currently
   * visible. Safe to call when no banner is present; it is a no-op in that
   * case.
   */
  function removeBanner() {
    const existingBanner = document.getElementById(BANNER_ID);
    if (existingBanner) {
      existingBanner.remove();
    }
  }

  // ---------------------------------------------------------------------------
  // API layer
  // ---------------------------------------------------------------------------

  /**
   * Reads the Canvas API token previously saved by the teammate-owned token
   * entry flow without duplicating any token storage logic in the reminder
   * feature.
   *
   * The token is requested from the background service worker so this reminder
   * content script can reuse the shared extension storage contract instead of
   * reaching into storage directly.
   *
   * @returns {Promise<string|null>} Resolves with the saved Canvas token or null.
   */
  function getCanvasToken() {
    return new Promise((resolve) => {
      if (!globalThis.chrome?.runtime?.sendMessage) {
        resolve(null);
        return;
      }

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
   * Builds request headers for reminder API calls.
   *
   * The saved Canvas token is forwarded in a namespaced header so the reminder
   * backend can opt into using the same user-supplied token without requiring a
   * second token entry flow for the reminder feature.
   *
   * @returns {Promise<Record<string, string>>} Resolves with request headers.
   */
  function buildReminderHeadersFromToken(canvasToken) {
    if (!canvasToken) {
      return {};
    }

    return {
      "X-Canvas-Token": canvasToken,
    };
  }

  async function buildReminderRequestHeaders() {
    const canvasToken = await getCanvasToken();
    return buildReminderHeadersFromToken(canvasToken);
  }

  /**
   * Fetches the list of active popup reminders from the backend reminder API.
   *
   * The request is routed through fetchWithTimeout so it is automatically
   * cancelled if the backend does not respond within REQUEST_TIMEOUT_MS. HTTP
   * error statuses (4xx, 5xx) are converted to rejected promises so callers
   * can handle all failure modes in a single catch block.
   *
   * @returns {Promise<Object[]>} Resolves with the reminder array on success.
   * @throws {Error} Rejects when the HTTP status is not OK or the request times out.
   */
  async function getReminderData() {
    const headers = await buildReminderRequestHeaders();
    const response = await fetchWithTimeout(
      `${REMINDER_API_BASE_URL}/api/reminders/active`,
      { headers }
    );

    if (!response.ok) {
      throw new Error(`Load failed with HTTP ${response.status}`);
    }

    return response.json();
  }

  // ---------------------------------------------------------------------------
  // Onboarding helpers
  // ---------------------------------------------------------------------------

  /**
   * Writes values into chrome.storage.sync so the onboarding flow can preserve
   * the shared Canvas token and completion flag without modifying teammate code.
   *
   * @param {Object} values - Key/value pairs to persist into synced storage.
   * @returns {Promise<void>} Resolves once the write finishes.
   */
  function setSyncStorage(values) {
    return new Promise((resolve, reject) => {
      if (!globalThis.chrome?.storage?.sync?.set) {
        reject(new Error("chrome.storage.sync.set is unavailable"));
        return;
      }

      chrome.storage.sync.set(values, () => {
        if (chrome.runtime?.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }

        resolve();
      });
    });
  }

  /**
   * Reads reminder-specific onboarding and popup state from synced storage.
   *
   * @returns {Promise<Object>} Stored reminder UI settings with safe defaults.
   */
  function getReminderUiState() {
    return new Promise((resolve) => {
      if (!globalThis.chrome?.storage?.sync?.get) {
        resolve({
          mode: "custom",
          customHours: 0,
          customMinutes: 15,
          dueWindowDays: DEFAULT_DUE_WINDOW_DAYS,
        });
        return;
      }

      chrome.storage.sync.get(Object.values(REMINDER_SETTINGS_STORAGE_KEYS), (result) => {
        resolve({
          mode: typeof result[REMINDER_SETTINGS_STORAGE_KEYS.mode] === "string"
            ? result[REMINDER_SETTINGS_STORAGE_KEYS.mode]
            : "custom",
          customHours: Number.isFinite(Number(result[REMINDER_SETTINGS_STORAGE_KEYS.customHours]))
            ? Number(result[REMINDER_SETTINGS_STORAGE_KEYS.customHours])
            : 0,
          customMinutes: Number.isFinite(Number(result[REMINDER_SETTINGS_STORAGE_KEYS.customMinutes]))
            ? Number(result[REMINDER_SETTINGS_STORAGE_KEYS.customMinutes])
            : 15,
          dueWindowDays: Number.isFinite(Number(result[REMINDER_SETTINGS_STORAGE_KEYS.dueWindowDays]))
            ? Number(result[REMINDER_SETTINGS_STORAGE_KEYS.dueWindowDays])
            : DEFAULT_DUE_WINDOW_DAYS,
        });
      });
    });
  }

  /**
   * Persists reminder-specific onboarding state without modifying teammate keys.
   *
   * @param {Object} state - Reminder UI settings to save.
   * @returns {Promise<void>} Resolves once the settings are written.
   */
  async function setReminderUiState(state) {
    await setSyncStorage({
      [REMINDER_SETTINGS_STORAGE_KEYS.mode]: state.mode,
      [REMINDER_SETTINGS_STORAGE_KEYS.customHours]: state.customHours,
      [REMINDER_SETTINGS_STORAGE_KEYS.customMinutes]: state.customMinutes,
      [REMINDER_SETTINGS_STORAGE_KEYS.dueWindowDays]: state.dueWindowDays,
    });
  }

  /**
   * Saves the onboarding-selected reminder interval using the same reminder rule
   * endpoints as the popup settings screen, but with the freshly entered token.
   *
   * @param {number} offsetMinutes - Reminder lead time selected in onboarding.
   * @param {string} canvasToken - Canvas token entered into the onboarding form.
   * @returns {Promise<void>} Resolves after the rule update request completes.
   */
  async function saveOnboardingReminderInterval(offsetMinutes, canvasToken) {
    const headers = buildReminderHeadersFromToken(canvasToken);
    const ruleResponse = await fetchWithTimeout(
      `${REMINDER_API_BASE_URL}/api/reminders/rules`,
      { headers }
    );
    if (!ruleResponse.ok) {
      throw new Error(`Rule lookup failed with HTTP ${ruleResponse.status}`);
    }

    const rule = await ruleResponse.json();
    if (!rule?.id) {
      throw new Error("Reminder rule id missing from onboarding lookup");
    }

    const updateResponse = await fetchWithTimeout(
      `${REMINDER_API_BASE_URL}/api/reminders/rules/${rule.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ offsetMinutes }),
      }
    );
    if (!updateResponse.ok) {
      throw new Error(`Rule update failed with HTTP ${updateResponse.status}`);
    }
  }

  /**
   * Maps the onboarding on/off toggle onto both reminder preference flags so a
   * single first-run control fully enables or disables reminder behavior.
   *
   * @param {boolean} remindersEnabled - Desired first-run reminder state.
   * @returns {Promise<void>} Resolves after the preference PATCH succeeds.
   */
  async function saveOnboardingReminderPreferences(remindersEnabled) {
    if (!globalThis.canvasExtPreferences) {
      throw new Error("canvasExtPreferences is unavailable");
    }

    await globalThis.canvasExtPreferences.getPreferences();
    const savedPreferences = await globalThis.canvasExtPreferences.updatePreferences({
      remindersEnabled,
      popupRemindersEnabled: remindersEnabled,
    });

    if (
      savedPreferences.remindersEnabled !== remindersEnabled ||
      savedPreferences.popupRemindersEnabled !== remindersEnabled
    ) {
      throw new Error("Reminder onboarding preference update did not persist");
    }
  }

  /**
   * Inserts a namespaced reminder toggle into the teammate-owned onboarding
   * modal without rewriting that modal's markup or flow.
   *
   * @param {HTMLElement} overlay - Existing onboarding overlay element.
   * @returns {HTMLInputElement|null} The injected checkbox, or null on failure.
   */
  function injectOnboardingReminderToggle(overlay) {
    if (!overlay || overlay.querySelector(`#${ONBOARDING_TOGGLE_ID}`)) {
      return overlay?.querySelector(`#${ONBOARDING_TOGGLE_ID}`) || null;
    }

    const status = overlay.querySelector(`#${ONBOARDING_STATUS_ID}`);
    if (!status || !status.parentElement) {
      return null;
    }

    const section = document.createElement("label");
    section.id = ONBOARDING_TOGGLE_SECTION_ID;
    section.style.display = "flex";
    section.style.alignItems = "center";
    section.style.gap = "8px";
    section.style.marginBottom = "12px";
    section.style.fontSize = "14px";
    section.style.fontWeight = "600";

    const checkbox = document.createElement("input");
    checkbox.id = ONBOARDING_TOGGLE_ID;
    checkbox.type = "checkbox";
    checkbox.checked = true;

    const text = document.createElement("span");
    text.textContent = "Turn on reminder banner";

    section.append(checkbox, text);
    status.parentElement.insertBefore(section, status);
    return checkbox;
  }

  /**
   * ylim76: extends the teammate-owned onboarding interval selector with an
   * "Immediately" option so demo users can force a reminder banner right away.
   *
   * @param {HTMLElement} overlay - Existing onboarding overlay element.
   * @returns {void}
   */
  function injectOnboardingImmediateOption(overlay) {
    const intervalSelect = overlay?.querySelector(`#${ONBOARDING_INTERVAL_ID}`);
    if (!intervalSelect) {
      return;
    }

    intervalSelect.innerHTML = "";

    const immediateOption = document.createElement("option");
    immediateOption.value = "immediate";
    immediateOption.textContent = "Immediately";

    const customOption = document.createElement("option");
    customOption.value = "custom";
    customOption.textContent = "Custom";

    intervalSelect.append(immediateOption, customOption);
  }

  /**
   * Adds custom timing fields and a due-window input to the teammate-owned
   * onboarding modal so users can fully configure reminder scope.
   *
   * @param {HTMLElement} overlay - Existing onboarding overlay element.
   * @returns {Object} References to the injected onboarding controls.
   */
  function ensureOnboardingReminderControls(overlay) {
    const intervalSelect = overlay?.querySelector(`#${ONBOARDING_INTERVAL_ID}`);
    const status = overlay?.querySelector(`#${ONBOARDING_STATUS_ID}`);
    if (!intervalSelect || !status || !status.parentElement) {
      return {};
    }

    let customRow = overlay.querySelector(`#${ONBOARDING_CUSTOM_ROW_ID}`);
    if (!customRow) {
      customRow = document.createElement("div");
      customRow.id = ONBOARDING_CUSTOM_ROW_ID;
      customRow.style.display = "grid";
      customRow.style.gridTemplateColumns = "1fr 1fr";
      customRow.style.gap = "8px";
      customRow.style.marginBottom = "12px";

      // ylim76: onboarding gets its own custom offset controls so demo users
      // can define arbitrary lead times without touching teammate markup.
      const customHoursField = document.createElement("label");
      customHoursField.htmlFor = ONBOARDING_CUSTOM_HOURS_ID;
      customHoursField.textContent = "Hours";
      customHoursField.style.display = "block";
      customHoursField.style.fontSize = "13px";
      customHoursField.style.fontWeight = "600";

      const customHours = document.createElement("input");
      customHours.id = ONBOARDING_CUSTOM_HOURS_ID;
      customHours.type = "number";
      customHours.min = "0";
      customHours.step = "1";
      customHours.placeholder = "Hours";
      customHours.style.width = "100%";
      customHours.style.boxSizing = "border-box";
      customHours.style.padding = "8px";
      customHours.style.marginTop = "4px";

      const customMinutesField = document.createElement("label");
      customMinutesField.htmlFor = ONBOARDING_CUSTOM_MINUTES_ID;
      customMinutesField.textContent = "Minutes";
      customMinutesField.style.display = "block";
      customMinutesField.style.fontSize = "13px";
      customMinutesField.style.fontWeight = "600";

      const customMinutes = document.createElement("input");
      customMinutes.id = ONBOARDING_CUSTOM_MINUTES_ID;
      customMinutes.type = "number";
      customMinutes.min = "0";
      customMinutes.max = "59";
      customMinutes.step = "1";
      customMinutes.placeholder = "Minutes";
      customMinutes.style.width = "100%";
      customMinutes.style.boxSizing = "border-box";
      customMinutes.style.padding = "8px";
      customMinutes.style.marginTop = "4px";

      customHoursField.appendChild(customHours);
      customMinutesField.appendChild(customMinutes);
      customRow.append(customHoursField, customMinutesField);
      intervalSelect.insertAdjacentElement("afterend", customRow);
    }

    let dueWindowInput = overlay.querySelector(`#${ONBOARDING_DUE_WINDOW_ID}`);
    if (!dueWindowInput) {
      const dueWindowLabel = document.createElement("label");
      dueWindowLabel.htmlFor = ONBOARDING_DUE_WINDOW_ID;
      dueWindowLabel.textContent = "Only show tasks due within (days):";
      dueWindowLabel.style.display = "block";
      dueWindowLabel.style.fontSize = "13px";
      dueWindowLabel.style.fontWeight = "600";
      dueWindowLabel.style.marginBottom = "4px";

      dueWindowInput = document.createElement("input");
      dueWindowInput.id = ONBOARDING_DUE_WINDOW_ID;
      dueWindowInput.type = "number";
      dueWindowInput.min = "0";
      dueWindowInput.step = "1";
      dueWindowInput.style.width = "100%";
      dueWindowInput.style.boxSizing = "border-box";
      dueWindowInput.style.padding = "8px";
      dueWindowInput.style.marginBottom = "12px";

      customRow.insertAdjacentElement("afterend", dueWindowLabel);
      dueWindowLabel.insertAdjacentElement("afterend", dueWindowInput);
    }

    return {
      intervalSelect,
      customRow,
      customHoursInput: overlay.querySelector(`#${ONBOARDING_CUSTOM_HOURS_ID}`),
      customMinutesInput: overlay.querySelector(`#${ONBOARDING_CUSTOM_MINUTES_ID}`),
      dueWindowInput,
    };
  }

  /**
   * Computes the backend reminder offset from the onboarding controls.
   *
   * @param {HTMLSelectElement} intervalSelect - Mode selector.
   * @param {HTMLInputElement} customHoursInput - Hours field for custom mode.
   * @param {HTMLInputElement} customMinutesInput - Minutes field for custom mode.
   * @returns {number} Backend-ready offset in minutes.
   */
  function getOnboardingOffsetMinutes(intervalSelect, customHoursInput, customMinutesInput) {
    if (intervalSelect.value === "immediate") {
      return IMMEDIATE_REMINDER_OFFSET_MINUTES;
    }

    const hours = Math.max(0, Number(customHoursInput.value || 0));
    const minutes = Math.max(0, Number(customMinutesInput.value || 0));
    return (hours * 60) + minutes;
  }

  /**
   * Keeps custom onboarding inputs visible only when the user selects custom mode.
   *
   * @param {HTMLSelectElement} intervalSelect - Mode selector.
   * @param {HTMLElement} customRow - Custom offset input container.
   */
  function updateOnboardingCustomVisibility(intervalSelect, customRow) {
    if (!intervalSelect || !customRow) {
      return;
    }

    customRow.style.display = intervalSelect.value === "custom" ? "grid" : "none";
  }

  /**
   * Loads the saved preference state into the injected onboarding toggle so the
   * first-run UI reflects whatever reminder settings already exist server-side.
   *
   * @param {HTMLInputElement} toggle - Injected onboarding checkbox.
   * @returns {Promise<void>} Resolves once the initial checked state is applied.
   */
  async function hydrateOnboardingReminderToggle(toggle) {
    if (!toggle || !globalThis.canvasExtPreferences) {
      return;
    }

    const preferences = await globalThis.canvasExtPreferences.getPreferences();
    toggle.checked = preferences.remindersEnabled && preferences.popupRemindersEnabled;
  }

  /**
   * Reimplements the teammate-owned onboarding submit flow in capture phase so
   * the additional reminder toggle is saved atomically before the page reloads.
   *
   * @param {MouseEvent} event - Submit button click event.
   * @returns {Promise<void>} Resolves once the onboarding save flow finishes.
   */
  async function handleOnboardingSubmit(event) {
    const overlay = event.currentTarget.closest(`#${ONBOARDING_OVERLAY_ID}`);
    if (!overlay) {
      return;
    }

    const tokenInput = overlay.querySelector(`#${ONBOARDING_TOKEN_ID}`);
    const intervalSelect = overlay.querySelector(`#${ONBOARDING_INTERVAL_ID}`);
    const status = overlay.querySelector(`#${ONBOARDING_STATUS_ID}`);
    const submit = overlay.querySelector(`#${ONBOARDING_SUBMIT_ID}`);
    const toggle = overlay.querySelector(`#${ONBOARDING_TOGGLE_ID}`);
    const customHoursInput = overlay.querySelector(`#${ONBOARDING_CUSTOM_HOURS_ID}`);
    const customMinutesInput = overlay.querySelector(`#${ONBOARDING_CUSTOM_MINUTES_ID}`);
    const dueWindowInput = overlay.querySelector(`#${ONBOARDING_DUE_WINDOW_ID}`);
    if (!tokenInput || !intervalSelect || !status || !submit || !toggle) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();

    const canvasToken = tokenInput.value.trim();
    if (!canvasToken) {
      status.textContent = "Please enter your Canvas API token.";
      tokenInput.focus();
      return;
    }

    submit.disabled = true;
    submit.textContent = "Saving...";
    status.textContent = "";

    try {
      const offsetMinutes = getOnboardingOffsetMinutes(intervalSelect, customHoursInput, customMinutesInput);
      const dueWindowDays = Math.max(0, Number(dueWindowInput?.value || DEFAULT_DUE_WINDOW_DAYS));
      await setSyncStorage({ canvasToken });
      await saveOnboardingReminderInterval(offsetMinutes, canvasToken);
      await saveOnboardingReminderPreferences(toggle.checked);
      await setReminderUiState({
        mode: intervalSelect.value,
        customHours: Math.max(0, Number(customHoursInput?.value || 0)),
        customMinutes: Math.max(0, Number(customMinutesInput?.value || 0)),
        dueWindowDays,
      });
      await setSyncStorage({ [ONBOARDING_DONE_KEY]: true });
      window.location.reload();
    } catch (error) {
      console.log("Reminder onboarding save failed.", error);
      const httpMatch = error && error.message
        ? String(error.message).match(/HTTP\s+(\d{3})/i)
        : null;
      const detail = httpMatch ? ` (HTTP ${httpMatch[1]})` : "";
      status.textContent = `Could not save setup. Please try again.${detail}`;
      submit.disabled = false;
      submit.textContent = "Get Started";
    }
  }

  /**
   * Attaches the reminder toggle enhancement to a teammate-owned onboarding
   * overlay once it appears in the DOM.
   *
   * @param {HTMLElement} overlay - Existing onboarding overlay element.
   * @returns {void}
   */
  function enhanceOnboardingOverlay(overlay) {
    if (!overlay || overlay.dataset.ylim76ReminderEnhanced === "true") {
      return;
    }

    const toggle = injectOnboardingReminderToggle(overlay);
    const submit = overlay.querySelector(`#${ONBOARDING_SUBMIT_ID}`);
    const {
      intervalSelect,
      customRow,
      customHoursInput,
      customMinutesInput,
      dueWindowInput,
    } = ensureOnboardingReminderControls(overlay);
    if (!toggle || !submit || !intervalSelect || !customRow || !customHoursInput || !customMinutesInput || !dueWindowInput) {
      return;
    }

    injectOnboardingImmediateOption(overlay);
    overlay.dataset.ylim76ReminderEnhanced = "true";
    intervalSelect.addEventListener("change", () => {
      updateOnboardingCustomVisibility(intervalSelect, customRow);
    });
    submit.addEventListener("click", handleOnboardingSubmit, true);
    Promise.all([
      hydrateOnboardingReminderToggle(toggle),
      getReminderUiState(),
    ]).then(([, uiState]) => {
      intervalSelect.value = uiState.mode === "immediate" ? "immediate" : "custom";
      customHoursInput.value = String(uiState.customHours);
      customMinutesInput.value = String(uiState.customMinutes);
      dueWindowInput.value = String(uiState.dueWindowDays);
      updateOnboardingCustomVisibility(intervalSelect, customRow);
    }).catch((error) => {
      console.log("Reminder onboarding controls hydrate failed.", error);
    });
  }

  /**
   * Watches the DOM for the teammate-owned onboarding overlay so the reminder
   * toggle can be injected without modifying that file's modal template.
   */
  function startOnboardingEnhancer() {
    enhanceOnboardingOverlay(document.getElementById(ONBOARDING_OVERLAY_ID));

    if (onboardingObserver || !document.body) {
      return;
    }

    onboardingObserver = new MutationObserver(() => {
      enhanceOnboardingOverlay(document.getElementById(ONBOARDING_OVERLAY_ID));
    });
    onboardingObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  /**
   * Tears down the onboarding observer so tests can clean up DOM mutations
   * without leaving a live MutationObserver attached between module loads.
   */
  function stopOnboardingEnhancer() {
    if (onboardingObserver) {
      onboardingObserver.disconnect();
      onboardingObserver = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Banner rendering
  // ---------------------------------------------------------------------------

  /**
   * Builds and injects the reminder banner for one reminder item into the page.
   *
   * Any existing banner is removed before rendering so the page never shows
   * duplicate notification cards. The banner is a fixed-position floating
   * element at the top-centre of the viewport, positioned above all Canvas UI
   * layers using the maximum z-index value.
   *
   * The dismiss button calls PATCH /api/reminders/{deliveryId}/dismiss to
   * record the dismissal in the backend. The button is disabled while the
   * request is in flight to prevent double submissions. The banner is removed
   * only after the backend confirms success. On network or HTTP failure the
   * button is re-enabled so the student can retry without reloading the page.
   * After a successful dismiss, loadReminderBanner is called immediately so
   * the next pending reminder (if any) appears without waiting for the next
   * polling interval.
   *
   * @param {Object} reminder - Reminder payload returned by the backend.
   * @param {number} reminder.deliveryId - Delivery record identifier used for the dismiss call.
   * @param {string} [reminder.todoTitle] - Title of the associated to-do item shown in the banner.
   * @param {string} [reminder.courseName] - Course name shown below the title.
   * @param {string} [reminder.dueAt] - ISO-8601 due date of the to-do, formatted for display.
   */
  function renderBanner(reminder) {
    // Remove any previously shown banner before rendering the new one.
    removeBanner();
    ensureStyles();

    // Use a <section> element so the notification has semantic meaning and is
    // accessible to screen readers as a distinct region.
    const banner = document.createElement("section");
    banner.id = BANNER_ID;

    const label = document.createElement("p");
    label.className = "ylim76-reminder-label";
    label.textContent = "Reminder";

    const title = document.createElement("p");
    title.className = "ylim76-reminder-title";
    title.textContent = reminder.todoTitle || "Upcoming task";

    const course = document.createElement("p");
    course.className = "ylim76-reminder-meta";
    course.textContent = reminder.courseName
      ? `Course: ${reminder.courseName}`
      : "Course: Not provided";

    const due = document.createElement("p");
    due.className = "ylim76-reminder-meta";
    due.textContent = `Due: ${formatDateTime(reminder.dueAt)}`;

    const actions = document.createElement("div");
    actions.className = "ylim76-reminder-actions";

    const dismissButton = document.createElement("button");
    dismissButton.type = "button";
    dismissButton.className = "ylim76-reminder-dismiss";
    dismissButton.textContent = "Dismiss";

    dismissButton.addEventListener("click", async () => {
      // Disable the button immediately to prevent duplicate dismiss requests
      // if the student clicks more than once before the response arrives.
      dismissButton.disabled = true;
      dismissButton.textContent = "Dismissing...";

      try {
        const headers = await buildReminderRequestHeaders();
        const response = await fetchWithTimeout(
          `${REMINDER_API_BASE_URL}/api/reminders/${reminder.deliveryId}/dismiss`,
          {
            method: "PATCH",
            headers,
          }
        );

        if (!response.ok) {
          throw new Error(`Dismiss failed with HTTP ${response.status}`);
        }

        // Removal is deferred until the backend confirms so the student always
        // knows whether the action succeeded.
        removeBanner();

        // Immediately load the next pending reminder so the student does not
        // have to wait for the next polling cycle to see it.
        loadReminderBanner();

      } catch (error) {
        // Re-enable the button so the student can retry without a page reload.
        console.log("Reminder banner dismiss failed.", error);
        dismissButton.disabled = false;
        dismissButton.textContent = "Dismiss";
      }
    });

    actions.appendChild(dismissButton);
    banner.append(label, title, course, due, actions);
    document.body.appendChild(banner);
  }

  // ---------------------------------------------------------------------------
  // Load and polling
  // ---------------------------------------------------------------------------

  /**
   * Fetches active reminders from the backend and updates the banner state.
   *
   * If the backend returns one or more active reminders, the highest-priority
   * one is selected and rendered. If the backend returns an empty list the
   * current banner (if any) is removed so stale notifications are never left
   * on screen. All errors are caught and logged so that Canvas remains fully
   * usable when the backend is down or the network request fails.
   *
   * @returns {Promise<void>} Resolves once the banner state has been updated.
   */
  async function loadReminderBanner() {
    if (!document.body) {
      return;
    }

    // Respect the user's saved preference toggles. Popup reminders may be
    // disabled at the reminder level (remindersEnabled) or only for the
    // in-page banner (popupRemindersEnabled); in either case, never render.
    if (globalThis.canvasExtPreferences) {
      const prefs = globalThis.canvasExtPreferences.getCachedPreferences();
      if (!prefs.remindersEnabled || !prefs.popupRemindersEnabled) {
        removeBanner();
        return;
      }
    }

    try {
      const reminders = filterRemindersByDueWindow(
        await getReminderData(),
        (await getReminderUiState()).dueWindowDays
      );

      if (!Array.isArray(reminders) || reminders.length === 0) {
        // No active reminders — clear any stale banner left from a previous load.
        removeBanner();
        return;
      }

      renderBanner(selectReminder(reminders));
    } catch (error) {
      // Fail silently so Canvas remains fully usable when the backend is
      // unavailable or the request is aborted by the timeout.
      console.log("Reminder banner load skipped.", error);
      removeBanner();
    }
  }

  /**
   * Filters reminders to only those due within the configured day window.
   *
   * A value of 0 means "due today" because the cutoff is the end of the
   * current local day rather than the current timestamp.
   *
   * @param {Object[]} reminders - Active reminder payloads from the backend.
   * @param {number} dueWindowDays - Number of days ahead to allow.
   * @returns {Object[]} Filtered reminder list.
   */
  function filterRemindersByDueWindow(reminders, dueWindowDays) {
    if (!Array.isArray(reminders)) {
      return [];
    }

    const normalizedWindow = Math.max(0, Number(dueWindowDays || 0));
    const cutoff = new Date();
    cutoff.setHours(23, 59, 59, 999);
    cutoff.setDate(cutoff.getDate() + normalizedWindow);

    return reminders.filter((reminder) => {
      if (!reminder?.dueAt) {
        return false;
      }

      // Reinterpret naive backend timestamps as UTC, same as formatDateTime.
      const rawDue = reminder.dueAt;
      const normalizedDue = typeof rawDue === "string" && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(rawDue)
        ? `${rawDue}Z`
        : rawDue;
      const dueDate = new Date(normalizedDue);
      return !Number.isNaN(dueDate.getTime()) && dueDate <= cutoff;
    });
  }

  /**
   * Starts the periodic polling loop that refreshes the reminder banner while
   * the Canvas tab is visible.
   *
   * Repeated calls while polling is already active are no-ops so only one
   * interval is ever registered at a time. The interval is cleared and
   * restarted by the visibilitychange listener to pause polling when the
   * student switches away from the Canvas tab.
   */
  function startPolling() {
    if (pollingTimer !== null) {
      // Polling is already active; do not register a second interval.
      return;
    }

    pollingTimer = setInterval(loadReminderBanner, POLL_INTERVAL_MS);
  }

  /**
   * Stops the periodic polling loop started by startPolling.
   *
   * Clears the stored interval handle and resets pollingTimer to null so
   * startPolling can safely register a new interval on the next call. Safe to
   * call when polling is not currently active.
   */
  function stopPolling() {
    if (pollingTimer !== null) {
      clearInterval(pollingTimer);
      pollingTimer = null;
    }
  }

  function scheduleReminderBannerRefresh() {
    if (chatRefreshTimer !== null) {
      clearTimeout(chatRefreshTimer);
    }

    chatRefreshTimer = window.setTimeout(() => {
      chatRefreshTimer = null;
      void loadReminderBanner();
    }, 150);
  }

  function handleChatUiRefreshMessage(event) {
    if (!event?.data || event.data.type !== CHAT_UI_REFRESH_MESSAGE_TYPE) {
      return;
    }

    const targets = Array.isArray(event.data.targets) ? event.data.targets : [];
    if (targets.length > 0 && !targets.includes("reminder")) {
      return;
    }

    scheduleReminderBannerRefresh();
  }

  // ---------------------------------------------------------------------------
  // Visibility-aware lifecycle
  // ---------------------------------------------------------------------------

  // Pause polling when the student navigates away from the Canvas tab and
  // resume it when the tab becomes active again. This prevents the extension
  // from sending backend requests while the tab is in the background, which
  // would waste network resources without any visible benefit to the student.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      stopPolling();
    } else {
      // Refresh immediately when the tab becomes visible so the student sees
      // current reminder data without waiting for the next poll interval.
      loadReminderBanner();
      startPolling();
    }
  });
  window.addEventListener("message", handleChatUiRefreshMessage);

  // Start the initial load and polling loop once the DOM is ready.
  // Using { once: true } ensures the listener is automatically removed after
  // the first DOMContentLoaded event so it does not fire on subsequent
  // navigations within the same page lifecycle.
  /**
   * Warms the preferences cache (if the preferences API module loaded) and
   * then kicks off the initial banner load. This ensures the remindersEnabled
   * and popupRemindersEnabled toggles are honored on the very first render
   * instead of waiting for the second polling tick.
   */
  async function bootstrap() {
    if (globalThis.canvasExtPreferences) {
      await globalThis.canvasExtPreferences.getPreferences();
    }
    startOnboardingEnhancer();
    loadReminderBanner();
    startPolling();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  } else {
    bootstrap();
  }

  /**
   * Exports pure utility functions for Node-based unit testing.
   * The guard prevents this block from executing in the browser where the
   * module object is not defined, so the content script is unaffected.
   */
  if (typeof module !== 'undefined' && module.exports) {
    globalThis.__ylim76StopOnboardingEnhancer = stopOnboardingEnhancer;
    module.exports = {
      enhanceOnboardingOverlay,
      filterRemindersByDueWindow,
      parseTime,
      saveOnboardingReminderPreferences,
      selectReminder,
      setSyncStorage,
      saveOnboardingReminderInterval,
      stopOnboardingEnhancer,
      formatDateTime
    };
  }
})();

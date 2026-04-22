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
  const IMMEDIATE_REMINDER_OFFSET_MINUTES = -1;
  const REMINDER_SETTINGS_STORAGE_KEYS = {
    mode: "ylim76ReminderMode",
    customHours: "ylim76ReminderCustomHours",
    customMinutes: "ylim76ReminderCustomMinutes",
    dueWindowDays: "ylim76ReminderDueWindowDays",
  };
  const DEFAULT_DUE_WINDOW_DAYS = 0;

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

  /**
   * ylim76: reads reminder-specific UI state from synced extension storage so
   * custom timing inputs and the due-window filter persist across reloads.
   *
   * @returns {Promise<Object>} Stored reminder UI settings with safe defaults.
   */
  function getReminderUiState() {
    return new Promise((resolve) => {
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
   * ylim76: persists reminder-specific UI state without touching teammate-owned
   * preference records or storage keys.
   *
   * @param {Object} state - Reminder UI settings to persist.
   * @returns {Promise<void>} Resolves once the storage write completes.
   */
  function setReminderUiState(state) {
    return new Promise((resolve) => {
      chrome.storage.sync.set({
        [REMINDER_SETTINGS_STORAGE_KEYS.mode]: state.mode,
        [REMINDER_SETTINGS_STORAGE_KEYS.customHours]: state.customHours,
        [REMINDER_SETTINGS_STORAGE_KEYS.customMinutes]: state.customMinutes,
        [REMINDER_SETTINGS_STORAGE_KEYS.dueWindowDays]: state.dueWindowDays,
      }, resolve);
    });
  }

  // ---------------------------------------------------------------------------
  // Rule load / save
  // ---------------------------------------------------------------------------

  /**
   * ylim76: adds the demo-time "Immediately" option without modifying the
   * teammate-owned popup markup file. The option value is a sentinel understood
   * by the backend to schedule the reminder for the current time.
   *
   * @param {HTMLSelectElement|null} intervalSelect - Reminder interval selector.
   */
  function ensureImmediateOption(intervalSelect) {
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
   * ylim76: injects custom hour/minute and due-window inputs into the existing
   * reminder settings section so we can expand the UX without editing shared HTML.
   *
   * @returns {Object} References to the injected controls.
   */
  function ensureReminderSettingsControls() {
    const intervalSelect = document.getElementById("ylim76-intervalSelect");
    if (!intervalSelect) {
      return {};
    }

    let customRow = document.getElementById("ylim76-custom-offset-row");
    if (!customRow) {
      customRow = document.createElement("div");
      customRow.id = "ylim76-custom-offset-row";
      customRow.style.display = "grid";
      customRow.style.gridTemplateColumns = "1fr 1fr";
      customRow.style.gap = "8px";
      customRow.style.marginBottom = "10px";

      // ylim76: custom timing controls let the user define an arbitrary lead
      // time while still reusing the backend's offsetMinutes rule field.
      const hoursField = document.createElement("label");
      hoursField.style.display = "block";
      hoursField.style.fontSize = "13px";
      hoursField.style.fontWeight = "600";
      hoursField.textContent = "Hours";

      const hoursInput = document.createElement("input");
      hoursInput.id = "ylim76-custom-hours";
      hoursInput.type = "number";
      hoursInput.min = "0";
      hoursInput.step = "1";
      hoursInput.placeholder = "Hours";
      hoursInput.style.width = "100%";
      hoursInput.style.boxSizing = "border-box";
      hoursInput.style.marginTop = "4px";
      hoursInput.style.padding = "5px";

      const minutesField = document.createElement("label");
      minutesField.style.display = "block";
      minutesField.style.fontSize = "13px";
      minutesField.style.fontWeight = "600";
      minutesField.textContent = "Minutes";

      const minutesInput = document.createElement("input");
      minutesInput.id = "ylim76-custom-minutes";
      minutesInput.type = "number";
      minutesInput.min = "0";
      minutesInput.max = "59";
      minutesInput.step = "1";
      minutesInput.placeholder = "Minutes";
      minutesInput.style.width = "100%";
      minutesInput.style.boxSizing = "border-box";
      minutesInput.style.marginTop = "4px";
      minutesInput.style.padding = "5px";

      hoursField.appendChild(hoursInput);
      minutesField.appendChild(minutesInput);
      customRow.append(hoursField, minutesField);
      intervalSelect.insertAdjacentElement("afterend", customRow);
    }

    let dueWindowInput = document.getElementById("ylim76-due-window-days");
    if (!dueWindowInput) {
      const dueWindowLabel = document.createElement("label");
      dueWindowLabel.id = "ylim76-due-window-label";
      dueWindowLabel.htmlFor = "ylim76-due-window-days";
      dueWindowLabel.textContent = "Only show tasks due within (days):";
      dueWindowLabel.style.display = "block";
      dueWindowLabel.style.marginBottom = "4px";
      dueWindowLabel.style.fontSize = "13px";

      dueWindowInput = document.createElement("input");
      dueWindowInput.id = "ylim76-due-window-days";
      dueWindowInput.type = "number";
      dueWindowInput.min = "0";
      dueWindowInput.step = "1";
      dueWindowInput.style.width = "100%";
      dueWindowInput.style.marginBottom = "10px";
      dueWindowInput.style.padding = "5px";
      dueWindowInput.style.boxSizing = "border-box";

      customRow.insertAdjacentElement("afterend", dueWindowLabel);
      dueWindowLabel.insertAdjacentElement("afterend", dueWindowInput);
    }

    return {
      intervalSelect,
      customRow,
      customHoursInput: document.getElementById("ylim76-custom-hours"),
      customMinutesInput: document.getElementById("ylim76-custom-minutes"),
      dueWindowInput,
    };
  }

  /**
   * Converts the popup controls into one backend offset value.
   *
   * @param {HTMLSelectElement} intervalSelect - Mode selector.
   * @param {HTMLInputElement} customHoursInput - Hours field for custom mode.
   * @param {HTMLInputElement} customMinutesInput - Minutes field for custom mode.
   * @returns {number} Backend-ready offset in minutes.
   */
  function getOffsetMinutesFromControls(intervalSelect, customHoursInput, customMinutesInput) {
    if (intervalSelect.value === "immediate") {
      return IMMEDIATE_REMINDER_OFFSET_MINUTES;
    }

    const hours = Math.max(0, Number(customHoursInput.value || 0));
    const minutes = Math.max(0, Number(customMinutesInput.value || 0));
    return (hours * 60) + minutes;
  }

  /**
   * Syncs the visibility of custom timing inputs with the chosen reminder mode.
   *
   * @param {HTMLSelectElement} intervalSelect - Mode selector.
   * @param {HTMLElement} customRow - Container holding custom timing inputs.
   */
  function updateCustomControlsVisibility(intervalSelect, customRow) {
    if (!intervalSelect || !customRow) {
      return;
    }

    customRow.style.display = intervalSelect.value === "custom" ? "grid" : "none";
  }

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
    const {
      intervalSelect,
      customRow,
      customHoursInput,
      customMinutesInput,
      dueWindowInput,
    } = ensureReminderSettingsControls();
    if (!intervalSelect || !customHoursInput || !customMinutesInput || !dueWindowInput) {
      return;
    }

    ensureImmediateOption(intervalSelect);

    try {
      const uiState = await getReminderUiState();
      const headers = await buildHeaders();
      const response = await fetch(`${REMINDER_API_BASE}/api/reminders/rules`, { headers });
      if (!response.ok) {
        return;
      }

      const rule = await response.json();
      intervalSelect.dataset.ruleId = rule.id;
      if (rule.offsetMinutes === IMMEDIATE_REMINDER_OFFSET_MINUTES) {
        intervalSelect.value = "immediate";
      } else {
        intervalSelect.value = "custom";
        const totalMinutes = rule.offsetMinutes;
        customHoursInput.value = String(Math.floor(totalMinutes / 60));
        customMinutesInput.value = String(totalMinutes % 60);
      }

      if (uiState.mode === "custom" && rule.offsetMinutes !== IMMEDIATE_REMINDER_OFFSET_MINUTES) {
        customHoursInput.value = String(uiState.customHours);
        customMinutesInput.value = String(uiState.customMinutes);
      }
      dueWindowInput.value = String(uiState.dueWindowDays);
      updateCustomControlsVisibility(intervalSelect, customRow);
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
    const customHoursInput = document.getElementById("ylim76-custom-hours");
    const customMinutesInput = document.getElementById("ylim76-custom-minutes");
    const dueWindowInput = document.getElementById("ylim76-due-window-days");
    if (
      !intervalSelect ||
      !intervalSelect.dataset.ruleId ||
      !customHoursInput ||
      !customMinutesInput ||
      !dueWindowInput
    ) {
      return;
    }

    const offsetMinutes = getOffsetMinutesFromControls(intervalSelect, customHoursInput, customMinutesInput);
    const dueWindowDays = Math.max(0, Number(dueWindowInput.value || DEFAULT_DUE_WINDOW_DAYS));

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

      await setReminderUiState({
        mode: intervalSelect.value,
        customHours: Math.max(0, Number(customHoursInput.value || 0)),
        customMinutes: Math.max(0, Number(customMinutesInput.value || 0)),
        dueWindowDays,
      });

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

  const {
    intervalSelect,
    customRow,
    customHoursInput,
    customMinutesInput,
    dueWindowInput,
  } = ensureReminderSettingsControls();
  if (intervalSelect && customRow && customHoursInput && customMinutesInput && dueWindowInput) {
    ensureImmediateOption(intervalSelect);
    intervalSelect.addEventListener("change", async () => {
      updateCustomControlsVisibility(intervalSelect, customRow);
      await saveReminderRule();
    });
    [customHoursInput, customMinutesInput, dueWindowInput].forEach((input) => {
      input.addEventListener("change", saveReminderRule);
    });
  }

  loadReminderRule();
})();

// Reminder banner feature added by Yeongseok Lim.
// This file is intentionally isolated from teammate-owned to-do sidebar code.
(function reminderBannerBootstrap() {
  const REMINDER_API_BASE_URL = "http://localhost:8080";
  const BANNER_ID = "ylim76-reminder-banner";
  const STYLE_ID = "ylim76-reminder-banner-style";
  // Yeongseok Lim: temporary demo toggle for local extension verification
  // while the backend/database environment is still unstable.
  const USE_MOCK_REMINDER_DATA = true;
  // Yeongseok Lim: temporary demo payload so the in-page banner can be
  // visually verified in Chrome without a live reminder API response.
  const MOCK_REMINDERS = [
    {
      deliveryId: 9001,
      scheduledFor: "2026-03-23T12:00:00",
      todoTitle: "Finish reminder banner demo",
      dueAt: "2026-03-24T23:00:00",
      courseName: "CS506",
      status: "pending"
    }
  ];

  function parseTime(value) {
    if (!value) {
      return Number.POSITIVE_INFINITY;
    }

    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
  }

  function selectReminder(reminders) {
    // Yeongseok Lim: show only one reminder in v1 to avoid overlapping the
    // existing Canvas UI and teammate-owned sidebar work.
    return [...reminders].sort((left, right) => {
      const dueDifference = parseTime(left.dueAt) - parseTime(right.dueAt);
      if (dueDifference !== 0) {
        return dueDifference;
      }

      return parseTime(left.scheduledFor) - parseTime(right.scheduledFor);
    })[0];
  }

  function formatDateTime(value) {
    if (!value) {
      return "No due date";
    }

    const parsed = new Date(value);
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

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) {
      return;
    }

    // Yeongseok Lim: inject styles from this module so no teammate-owned CSS
    // files need to be edited for the reminder notification feature.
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

  function removeBanner() {
    const existingBanner = document.getElementById(BANNER_ID);
    if (existingBanner) {
      existingBanner.remove();
    }
  }

  function getReminderData() {
    if (USE_MOCK_REMINDER_DATA) {
      return Promise.resolve(MOCK_REMINDERS);
    }

    // Yeongseok Lim: real reminder data source for the final integration path.
    return fetch(`${REMINDER_API_BASE_URL}/api/reminders/active`).then((response) => {
      if (!response.ok) {
        throw new Error(`Load failed with HTTP ${response.status}`);
      }

      return response.json();
    });
  }

  function renderBanner(reminder) {
    // Yeongseok Lim: remove any previous banner before rendering so the page
    // never shows duplicate reminder cards.
    removeBanner();
    ensureStyles();

    // Yeongseok Lim: create a floating in-page notification instead of using
    // the extension popup so the reminder is visible directly inside Canvas.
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
      if (USE_MOCK_REMINDER_DATA) {
        // Yeongseok Lim: in mock mode, dismiss locally so UI behavior can be
        // demonstrated without relying on backend availability.
        removeBanner();
        return;
      }

      // Yeongseok Lim: real dismiss flow updates backend state and removes the
      // banner only after the API confirms success.
      dismissButton.disabled = true;
      dismissButton.textContent = "Dismissing...";

      try {
        const response = await fetch(
          `${REMINDER_API_BASE_URL}/api/reminders/${reminder.deliveryId}/dismiss`,
          { method: "PATCH" }
        );

        if (!response.ok) {
          throw new Error(`Dismiss failed with HTTP ${response.status}`);
        }

        removeBanner();
      } catch (error) {
        console.log("Reminder banner dismiss failed.", error);
        dismissButton.disabled = false;
        dismissButton.textContent = "Dismiss";
      }
    });

    actions.appendChild(dismissButton);
    banner.append(label, title, course, due, actions);
    document.body.appendChild(banner);
  }

  async function loadReminderBanner() {
    if (!document.body) {
      return;
    }

    try {
      const reminders = await getReminderData();
      if (!Array.isArray(reminders) || reminders.length === 0) {
        // Yeongseok Lim: render nothing when no active reminders exist so the
        // page layout stays unchanged.
        removeBanner();
        return;
      }

      renderBanner(selectReminder(reminders));
    } catch (error) {
      // Yeongseok Lim: fail quietly on the page and keep Canvas usable if the
      // reminder request cannot be completed.
      console.log("Reminder banner load skipped.", error);
      removeBanner();
    }
  }

  if (document.readyState === "loading") {
    // Yeongseok Lim: wait for the initial DOM before injecting the reminder UI.
    document.addEventListener("DOMContentLoaded", loadReminderBanner, { once: true });
  } else {
    loadReminderBanner();
  }

  /**
  *  exporting javascript functions for testing
  */
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      parseTime,
      selectReminder,
      formatDateTime
    };
  }
})();

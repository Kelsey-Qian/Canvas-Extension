/**
 * preferencesPanel.js
 * Wires the extension popup preference controls to GET/PATCH /api/preferences.
 * On popup open, loads current preferences and reflects them in the form.
 * On any control change, PATCHes the full merged preference payload so values
 * are persisted in the database and survive extension restarts.
 */

(function preferencesPanelBootstrap() {
  const api = window.canvasExtPreferences;
  if (!api) {
    return;
  }

  const themeSelect = document.getElementById("jq-theme-select");
  const sidebarCheckbox = document.getElementById("jq-sidebar-collapsed");
  const chatCheckbox = document.getElementById("jq-chat-expanded");
  const remindersCheckbox = document.getElementById("jq-reminders-enabled");
  const popupRemindersCheckbox = document.getElementById("jq-popup-reminders-enabled");
  const status = document.getElementById("jq-prefs-status");

  if (!themeSelect) {
    return;
  }

  function applyToForm(prefs) {
    themeSelect.value = prefs.theme;
    sidebarCheckbox.checked = prefs.sidebarCollapsed;
    chatCheckbox.checked = prefs.chatExpanded;
    remindersCheckbox.checked = prefs.remindersEnabled;
    popupRemindersCheckbox.checked = prefs.popupRemindersEnabled;
  }

  async function onChange() {
    status.innerText = "Saving...";
    await api.updatePreferences({
      theme: themeSelect.value,
      sidebarCollapsed: sidebarCheckbox.checked,
      chatExpanded: chatCheckbox.checked,
      remindersEnabled: remindersCheckbox.checked,
      popupRemindersEnabled: popupRemindersCheckbox.checked,
    });
    status.innerText = "Saved!";
    setTimeout(() => { status.innerText = ""; }, 1500);
  }

  [themeSelect, sidebarCheckbox, chatCheckbox, remindersCheckbox, popupRemindersCheckbox]
    .forEach((el) => el.addEventListener("change", onChange));

  api.getPreferences().then(applyToForm);
})();

/**
 * Tests for preferencesPanel.js.
 *
 * The panel script is an IIFE that reads window.canvasExtPreferences and wires
 * up the popup form controls. Each test builds a fresh jsdom document with the
 * expected control ids, stubs out canvasExtPreferences, and then loads the
 * script so the IIFE runs against the prepared fixtures.
 */

function buildDom() {
  document.body.innerHTML = `
    <select id="jq-theme-select">
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
    <input type="checkbox" id="jq-sidebar-collapsed" />
    <input type="checkbox" id="jq-chat-expanded" />
    <input type="checkbox" id="jq-reminders-enabled" />
    <input type="checkbox" id="jq-popup-reminders-enabled" />
    <div id="jq-prefs-status"></div>
  `;
}

function buildPreferencesStub(initial) {
  return {
    getPreferences: jest.fn().mockResolvedValue(initial),
    updatePreferences: jest.fn().mockResolvedValue(initial),
    getCachedPreferences: jest.fn().mockReturnValue(initial),
    subscribe: jest.fn(),
  };
}

async function runPanel() {
  jest.resetModules();
  require('./preferencesPanel.js');
  // The IIFE awaits getPreferences(); flush the microtask queue so state is
  // applied to the DOM before the test makes assertions.
  await Promise.resolve();
  await Promise.resolve();
}

describe('preferencesPanel', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    document.body.innerHTML = '';
    delete window.canvasExtPreferences;
  });

  test('no-op when canvasExtPreferences is not attached', async () => {
    buildDom();
    // No window.canvasExtPreferences — module should bail out silently.
    await expect(runPanel()).resolves.not.toThrow();
    expect(document.getElementById('jq-theme-select').value).toBe('light');
  });

  test('no-op when popup DOM controls are missing (e.g. not on dashboard page)', async () => {
    // Empty body; the module should bail without throwing.
    document.body.innerHTML = '';
    window.canvasExtPreferences = buildPreferencesStub({
      theme: 'dark',
      sidebarCollapsed: true,
      chatExpanded: false,
      remindersEnabled: true,
      popupRemindersEnabled: false,
    });

    await expect(runPanel()).resolves.not.toThrow();
    expect(window.canvasExtPreferences.getPreferences).not.toHaveBeenCalled();
  });

  test('initial load reflects server preferences into the form', async () => {
    buildDom();
    window.canvasExtPreferences = buildPreferencesStub({
      theme: 'dark',
      sidebarCollapsed: true,
      chatExpanded: false,
      remindersEnabled: true,
      popupRemindersEnabled: false,
    });

    await runPanel();

    expect(document.getElementById('jq-theme-select').value).toBe('dark');
    expect(document.getElementById('jq-sidebar-collapsed').checked).toBe(true);
    expect(document.getElementById('jq-chat-expanded').checked).toBe(false);
    expect(document.getElementById('jq-reminders-enabled').checked).toBe(true);
    expect(document.getElementById('jq-popup-reminders-enabled').checked).toBe(false);
  });

  test('changing the theme select sends the full merged payload to updatePreferences', async () => {
    buildDom();
    const stub = buildPreferencesStub({
      theme: 'light',
      sidebarCollapsed: false,
      chatExpanded: true,
      remindersEnabled: true,
      popupRemindersEnabled: true,
    });
    window.canvasExtPreferences = stub;
    await runPanel();

    const themeSelect = document.getElementById('jq-theme-select');
    themeSelect.value = 'dark';
    themeSelect.dispatchEvent(new Event('change'));
    await Promise.resolve();

    expect(stub.updatePreferences).toHaveBeenCalledWith({
      theme: 'dark',
      sidebarCollapsed: false,
      chatExpanded: true,
      remindersEnabled: true,
      popupRemindersEnabled: true,
    });
  });

  test('changing any checkbox fires a PATCH and flashes Saved! in the status div', async () => {
    buildDom();
    const stub = buildPreferencesStub({
      theme: 'light',
      sidebarCollapsed: false,
      chatExpanded: true,
      remindersEnabled: true,
      popupRemindersEnabled: true,
    });
    window.canvasExtPreferences = stub;
    await runPanel();

    const sidebarCheckbox = document.getElementById('jq-sidebar-collapsed');
    sidebarCheckbox.checked = true;
    sidebarCheckbox.dispatchEvent(new Event('change'));
    await Promise.resolve();
    await Promise.resolve();

    expect(stub.updatePreferences).toHaveBeenCalledWith(
      expect.objectContaining({ sidebarCollapsed: true })
    );

    const status = document.getElementById('jq-prefs-status');
    expect(status.innerText).toBe('Saved!');

    // Status clears after 1500ms.
    jest.advanceTimersByTime(1500);
    expect(status.innerText).toBe('');
  });
});

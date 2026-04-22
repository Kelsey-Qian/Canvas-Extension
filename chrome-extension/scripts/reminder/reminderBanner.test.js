import '@testing-library/jest-dom';
import { waitFor } from '@testing-library/dom';

describe('Reminder Banner pop up and logic', () => {

  /**
   * Creates a minimal successful fetch response object for reminder API mocks.
   *
   * @param {unknown} payload - JSON payload returned by the mocked endpoint.
   * @returns {{ok: boolean, json: () => Promise<unknown>}} Mocked fetch response.
   */
  function createJsonResponse(payload) {
    return {
      ok: true,
      json: async () => payload,
    };
  }

  /**
   * Builds a backend-shaped preferences stub for onboarding and banner tests.
   *
   * @param {Object} initial - Initial preference payload returned by GET.
   * @returns {{getPreferences: jest.Mock, updatePreferences: jest.Mock, getCachedPreferences: jest.Mock, subscribe: jest.Mock}}
   */
  function createPreferencesStub(initial) {
    let current = { ...initial };
    return {
      getPreferences: jest.fn().mockImplementation(async () => ({ ...current })),
      updatePreferences: jest.fn().mockImplementation(async (updates) => {
        current = { ...current, ...updates };
        return { ...current };
      }),
      getCachedPreferences: jest.fn().mockImplementation(() => ({ ...current })),
      subscribe: jest.fn(),
    };
  }

  /**
   * Builds reminder UI state returned from chrome.storage.sync.get.
   *
   * @param {Partial<Object>} overrides - Test-specific storage overrides.
   * @returns {Object} Complete reminder UI state payload.
   */
  function createReminderStorageState(overrides = {}) {
    return {
      ylim76ReminderMode: 'custom',
      ylim76ReminderCustomHours: 0,
      ylim76ReminderCustomMinutes: 15,
      ylim76ReminderDueWindowDays: 0,
      ...overrides,
    };
  }

  /**
   * Creates the teammate-owned onboarding DOM skeleton so the reminder
   * enhancement can inject its own toggle without editing that template.
   */
  function buildOnboardingDom() {
    document.body.innerHTML = `
      <div id="canvas-extension-onboarding-overlay">
        <div>
          <input id="ce-onboard-token" type="text" value="demo-token" />
          <select id="ce-onboard-interval">
            <option value="15" selected>15 minutes</option>
            <option value="60">1 hour</option>
          </select>
          <div id="ce-onboard-status"></div>
          <button id="ce-onboard-submit" type="button">Get Started</button>
        </div>
      </div>
    `;
  }

  // run before each test to wipe the DOM clean (for pop up testing)
  beforeEach(() => {
    document.body.innerHTML = '';
    jest.resetModules();
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage: jest.fn((message, callback) => {
          if (message.type === 'getCanvasToken') {
            callback({ canvasToken: 'shared-token-123' });
            return;
          }

          callback({});
        }),
      },
      storage: {
        sync: {
          get: jest.fn((keys, callback) => callback(createReminderStorageState())),
          set: jest.fn((values, callback) => callback()),
        },
      },
    };
    // Provide an empty reminder list by default so utility-focused tests can
    // import the module without triggering noisy network errors.
    global.fetch = jest.fn().mockResolvedValue(createJsonResponse([]));
  });

  afterEach(() => {
    if (global.__ylim76StopOnboardingEnhancer) {
      global.__ylim76StopOnboardingEnhancer();
      delete global.__ylim76StopOnboardingEnhancer;
    }
    jest.clearAllMocks();
  });

  // !!! testing the helper function logic
  describe('helper function logic', () => {
    
    test('formatDateTime handles empty or invalid values', () => {
      const { formatDateTime } = require('./reminderBanner.js'); 
      
      // takes unformatted dates, applies helper function, checks against formatted date
      expect(formatDateTime(null)).toBe("No due date");
      // takes value that is not a time, makes sure nothing bad happens
      expect(formatDateTime("garbage-data")).toBe("garbage-data");
    });

    test('selectReminder picks task correctly', () => {
      const { selectReminder } = require('./reminderBanner.js');
      
      // creating three mock tasks with different due dates (and one that has no due date) to test the selectReminder function
      const mockData = [
        { todoTitle: "Task Due Next Year", dueAt: "2027-01-01T12:00:00" },
        { todoTitle: "Task Due Tomorrow", dueAt: "2026-03-25T12:00:00" },
        { todoTitle: "Task No Due Date", dueAt: null }
      ];

      // making sure that the most urgent task is the second, which is correctly selected
      const urgentTask = selectReminder(mockData);
      expect(urgentTask.todoTitle).toBe("Task Due Tomorrow");
    });

    test('filterRemindersByDueWindow keeps only reminders due within the configured day range', () => {
      const { filterRemindersByDueWindow } = require('./reminderBanner.js');
      const now = new Date();
      const dueToday = new Date(now);
      dueToday.setHours(23, 0, 0, 0);
      const dueTwoDaysLater = new Date(now);
      dueTwoDaysLater.setDate(dueTwoDaysLater.getDate() + 2);

      const filtered = filterRemindersByDueWindow([
        { todoTitle: 'Today task', dueAt: dueToday.toISOString() },
        { todoTitle: 'Future task', dueAt: dueTwoDaysLater.toISOString() },
      ], 0);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].todoTitle).toBe('Today task');
    });
  });

  // !!! testing to make sure the pop up shows on a given screen correctly
  describe('pop up shows on screen correctly', () => {

    test('automatically injects the reminder banner into the page', async () => {
      // Mock the live reminder API so the banner renders using backend-shaped data.
      global.fetch.mockResolvedValue(
        createJsonResponse([
          {
            deliveryId: 9001,
            scheduledFor: '2026-03-23T12:00:00',
            todoTitle: 'Finish reminder banner demo',
            dueAt: '2026-03-24T23:00:00',
            courseName: 'CS506',
            status: 'pending',
          },
        ])
      );

      require('./reminderBanner.js');

      // render the DOM
      await waitFor(() => {
        const banner = document.getElementById('ylim76-reminder-banner');
        expect(banner).toBeInTheDocument();

        // Verify the fetched reminder payload is rendered for the user.
        expect(banner.textContent).toContain('Reminder');
        expect(banner.textContent).toContain('Finish reminder banner demo');
        expect(banner.textContent).toContain('CS506');
      });

      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:8080/api/reminders/active',
        expect.objectContaining({
          headers: {
            'X-Canvas-Token': 'shared-token-123',
          },
          signal: expect.any(AbortSignal),
        })
      );
    });

    test('clicking dismiss correctly removes banner', async () => {
      // First request loads one active reminder, second request clears the banner
      // after a successful dismiss so the UI matches the backend state.
      global.fetch
        .mockResolvedValueOnce(
          createJsonResponse([
            {
              deliveryId: 9001,
              scheduledFor: '2026-03-23T12:00:00',
              todoTitle: 'Finish reminder banner demo',
              dueAt: '2026-03-24T23:00:00',
              courseName: 'CS506',
              status: 'pending',
            },
          ])
        )
        .mockResolvedValueOnce(createJsonResponse({ status: 'dismissed' }))
        .mockResolvedValueOnce(createJsonResponse([]));

      require('./reminderBanner.js');

      const banner = await waitFor(() => {
        const renderedBanner = document.getElementById('ylim76-reminder-banner');
        expect(renderedBanner).toBeInTheDocument();
        return renderedBanner;
      });

      // Locate the dismiss button once the reminder is visible.
      const dismissBtn = banner.querySelector('.ylim76-reminder-dismiss');
      expect(dismissBtn).toBeInTheDocument();

      dismissBtn.click();

      await waitFor(() => {
        expect(document.getElementById('ylim76-reminder-banner')).not.toBeInTheDocument();
      });

      expect(global.fetch).toHaveBeenNthCalledWith(
        2,
        'http://localhost:8080/api/reminders/9001/dismiss',
        expect.objectContaining({
          headers: {
            'X-Canvas-Token': 'shared-token-123',
          },
          method: 'PATCH',
          signal: expect.any(AbortSignal),
        })
      );
    });
  });

  describe('onboarding reminder toggle enhancement', () => {
    test('injects the reminder toggle and hydrates its saved state', async () => {
      buildOnboardingDom();
      window.canvasExtPreferences = createPreferencesStub({
        theme: 'light',
        sidebarCollapsed: false,
        chatExpanded: true,
        remindersEnabled: false,
        popupRemindersEnabled: false,
      });

      require('./reminderBanner.js');

      await waitFor(() => {
        const toggle = document.getElementById('ylim76-onboard-reminders-enabled');
        expect(toggle).toBeInTheDocument();
        expect(toggle.checked).toBe(false);
      });

      expect(document.querySelector('#ce-onboard-interval option[value="immediate"]')).toBeInTheDocument();
      expect(document.querySelector('#ce-onboard-interval option[value="custom"]')).toBeInTheDocument();
      expect(document.getElementById('ylim76-onboard-custom-hours')).toBeInTheDocument();
      expect(document.getElementById('ylim76-onboard-custom-minutes')).toBeInTheDocument();
      expect(document.getElementById('ylim76-onboard-due-window-days')).toBeInTheDocument();
    });

    test('submit saves token, interval, and reminder toggle together', async () => {
      buildOnboardingDom();
      const preferencesStub = createPreferencesStub({
        theme: 'light',
        sidebarCollapsed: false,
        chatExpanded: true,
        remindersEnabled: true,
        popupRemindersEnabled: true,
      });
      window.canvasExtPreferences = preferencesStub;
      global.chrome.storage.sync.get.mockImplementation((keys, callback) => {
        callback(createReminderStorageState({
          ylim76ReminderMode: 'immediate',
          ylim76ReminderDueWindowDays: 0,
        }));
      });

      global.fetch
        .mockResolvedValueOnce(createJsonResponse([]))
        .mockResolvedValueOnce(createJsonResponse({ id: 71 }))
        .mockResolvedValueOnce(createJsonResponse({ id: 71, offsetMinutes: -1 }));

      require('./reminderBanner.js');

      const toggle = await waitFor(() => {
        const injectedToggle = document.getElementById('ylim76-onboard-reminders-enabled');
        expect(injectedToggle).toBeInTheDocument();
        return injectedToggle;
      });

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      toggle.checked = false;
      document.getElementById('ce-onboard-interval').value = 'immediate';
      document.getElementById('ce-onboard-submit').click();

      await waitFor(() => {
        expect(preferencesStub.updatePreferences).toHaveBeenCalledWith({
          remindersEnabled: false,
          popupRemindersEnabled: false,
        });
      });

      expect(global.chrome.storage.sync.set).toHaveBeenNthCalledWith(
        1,
        { canvasToken: 'demo-token' },
        expect.any(Function)
      );
      expect(global.chrome.storage.sync.set).toHaveBeenNthCalledWith(
        2,
        {
          ylim76ReminderMode: 'immediate',
          ylim76ReminderCustomHours: 0,
          ylim76ReminderCustomMinutes: 15,
          ylim76ReminderDueWindowDays: 0,
        },
        expect.any(Function)
      );
      expect(global.chrome.storage.sync.set).toHaveBeenNthCalledWith(
        3,
        { canvasExtensionOnboardingDone: true },
        expect.any(Function)
      );
      expect(global.fetch).toHaveBeenNthCalledWith(
        2,
        'http://localhost:8080/api/reminders/rules',
        expect.objectContaining({
          headers: {
            'X-Canvas-Token': 'demo-token',
          },
          signal: expect.any(AbortSignal),
        })
      );
      expect(global.fetch).toHaveBeenNthCalledWith(
        3,
        'http://localhost:8080/api/reminders/rules/71',
        expect.objectContaining({
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Canvas-Token': 'demo-token',
          },
          body: JSON.stringify({ offsetMinutes: -1 }),
          signal: expect.any(AbortSignal),
        })
      );
      consoleErrorSpy.mockRestore();
    });
  });

});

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
    };
    // Provide an empty reminder list by default so utility-focused tests can
    // import the module without triggering noisy network errors.
    global.fetch = jest.fn().mockResolvedValue(createJsonResponse([]));
  });

  afterEach(() => {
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

});

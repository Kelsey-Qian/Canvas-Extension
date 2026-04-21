/**
 * Tests for preferencesApi.js.
 *
 * The module is an IIFE that attaches canvasExtPreferences to window/globalThis
 * on load and also exports via module.exports. We re-require the module between
 * tests with resetModules so each test starts from a clean cached-preferences
 * state (the module-private cache is what drives the merge-on-PATCH behavior
 * we care about verifying).
 */

const PREFERENCES_URL = "http://localhost:8080/api/preferences";

const SERVER_DEFAULTS = {
  id: 1,
  theme: "light",
  sidebarCollapsed: false,
  chatExpanded: true,
  remindersEnabled: true,
  popupRemindersEnabled: true,
};

function mockFetchOnce(status, body) {
  global.fetch.mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

function loadModule() {
  // Clear the cache so each test gets a fresh module with fresh default
  // preferences. Otherwise cached values from a previous test leak across.
  jest.resetModules();
  return require('./preferencesApi.js');
}

describe('preferencesApi', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    // Prevent console noise from the module's catch branches polluting output.
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('getPreferences', () => {
    test('returns normalized preferences from a successful GET', async () => {
      const api = loadModule();
      mockFetchOnce(200, SERVER_DEFAULTS);

      const result = await api.getPreferences();

      expect(global.fetch).toHaveBeenCalledWith(
        PREFERENCES_URL,
        expect.objectContaining({ headers: { "Content-Type": "application/json" } })
      );
      expect(result).toEqual({
        theme: "light",
        sidebarCollapsed: false,
        chatExpanded: true,
        remindersEnabled: true,
        popupRemindersEnabled: true,
      });
    });

    test('falls back to cached defaults on HTTP error', async () => {
      const api = loadModule();
      mockFetchOnce(500, { message: "No application users found" });

      const result = await api.getPreferences();

      // Module defaults match the backend entity defaults.
      expect(result).toEqual({
        theme: "light",
        sidebarCollapsed: false,
        chatExpanded: true,
        remindersEnabled: true,
        popupRemindersEnabled: true,
      });
    });

    test('falls back to cached defaults on network error', async () => {
      const api = loadModule();
      global.fetch.mockRejectedValueOnce(new Error('network down'));

      const result = await api.getPreferences();

      expect(result.theme).toBe('light');
    });

    test('updates the cache so subsequent getCachedPreferences reflects the server value', async () => {
      const api = loadModule();
      mockFetchOnce(200, { ...SERVER_DEFAULTS, theme: 'dark' });

      await api.getPreferences();

      expect(api.getCachedPreferences().theme).toBe('dark');
    });

    test('coerces missing/invalid fields to normalized defaults', async () => {
      const api = loadModule();
      // Server payload with missing booleans and a non-string theme.
      mockFetchOnce(200, { id: 1, theme: null });

      const result = await api.getPreferences();

      expect(result.theme).toBe('light');
      expect(result.sidebarCollapsed).toBe(false);
      expect(result.chatExpanded).toBe(false);
      expect(result.remindersEnabled).toBe(false);
      expect(result.popupRemindersEnabled).toBe(false);
    });
  });

  describe('updatePreferences', () => {
    test('merges partial updates with cached values and sends full PATCH body', async () => {
      const api = loadModule();
      // Seed the cache with a known server state.
      mockFetchOnce(200, { ...SERVER_DEFAULTS, theme: 'dark', chatExpanded: false });
      await api.getPreferences();

      // PATCH with only one field should still send all 5 fields.
      mockFetchOnce(200, { ...SERVER_DEFAULTS, theme: 'dark', chatExpanded: false, sidebarCollapsed: true });
      await api.updatePreferences({ sidebarCollapsed: true });

      const patchCall = global.fetch.mock.calls[1];
      expect(patchCall[0]).toBe(PREFERENCES_URL);
      expect(patchCall[1].method).toBe('PATCH');
      const sentBody = JSON.parse(patchCall[1].body);
      expect(sentBody).toEqual({
        theme: 'dark',
        sidebarCollapsed: true,
        chatExpanded: false,
        remindersEnabled: true,
        popupRemindersEnabled: true,
      });
    });

    test('updates the cache with the server response (server is source of truth)', async () => {
      const api = loadModule();
      // Server flips a field we didn't ask about — cache should reflect that.
      mockFetchOnce(200, { ...SERVER_DEFAULTS, theme: 'dark' });
      await api.updatePreferences({ theme: 'dark' });

      expect(api.getCachedPreferences().theme).toBe('dark');
    });

    test('leaves cache untouched when PATCH fails', async () => {
      const api = loadModule();
      mockFetchOnce(200, SERVER_DEFAULTS);
      await api.getPreferences();
      const before = api.getCachedPreferences();

      mockFetchOnce(500, { message: 'boom' });
      await api.updatePreferences({ theme: 'dark' });

      expect(api.getCachedPreferences()).toEqual(before);
    });
  });

  describe('subscribe', () => {
    test('listeners are notified after a successful GET', async () => {
      const api = loadModule();
      const listener = jest.fn();
      api.subscribe(listener);

      mockFetchOnce(200, { ...SERVER_DEFAULTS, theme: 'dark' });
      await api.getPreferences();

      expect(listener).toHaveBeenCalledWith(expect.objectContaining({ theme: 'dark' }));
    });

    test('unsubscribe stops further notifications', async () => {
      const api = loadModule();
      const listener = jest.fn();
      const unsubscribe = api.subscribe(listener);
      unsubscribe();

      mockFetchOnce(200, SERVER_DEFAULTS);
      await api.getPreferences();

      expect(listener).not.toHaveBeenCalled();
    });
  });
});

/**
 * Canvas AI Chat Launcher - Content Script
 *
 * This script injects a floating launcher button in the bottom-right corner
 * that expands into a chat window when clicked.
 */

(function() {
  'use strict';

  // State management
  let isExpanded = false;
  let launcher = null;
  let chatContainer = null;
  let chatIframe = null;

  /**
   * Initialize the chat launcher UI
   */
  async function init() {
    // Only inject on Canvas pages
    if (!window.location.hostname.includes('instructure.com') &&
        !window.location.hostname.includes('canvas')) {
      console.log('[Canvas AI] Not a Canvas page, skipping injection');
      return;
    }

    createLauncher();
    createChatContainer();
    attachEventListeners();

    // Restore persisted chat-expanded state from the backend preference API so
    // the chat window remembers whether it was open across page reloads.
    if (window.canvasExtPreferences) {
      const prefs = await window.canvasExtPreferences.getPreferences();
      if (prefs.chatExpanded) {
        expandChat({ persist: false });
      }
    }

    console.log('[Canvas AI] Chat launcher initialized');
  }

  /**
   * Create the floating launcher button (collapsed state)
   */
  function createLauncher() {
    launcher = document.createElement('div');
    launcher.id = 'canvas-ai-launcher';
    launcher.innerHTML = `
      <div class="launcher-button">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
        <span class="launcher-badge">AI</span>
      </div>
    `;

    document.body.appendChild(launcher);
  }

  /**
   * Create the chat container (hidden by default)
   */
  function createChatContainer() {
    chatContainer = document.createElement('div');
    chatContainer.id = 'canvas-ai-chat-container';
    chatContainer.className = 'chat-collapsed';

    // Create header with minimize button
    const header = document.createElement('div');
    header.className = 'chat-window-header';
    header.innerHTML = `
      <div class="chat-window-title">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
        <span>Canvas AI Assistant</span>
      </div>
      <button id="canvas-ai-minimize" class="chat-minimize-button" title="Minimize">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
      </button>
    `;

    // Create iframe for React app
    chatIframe = document.createElement('iframe');
    chatIframe.id = 'canvas-ai-chat-iframe';
    chatIframe.src = chrome.runtime.getURL('chat/index.html');
    chatIframe.frameBorder = '0';

    chatContainer.appendChild(header);
    chatContainer.appendChild(chatIframe);
    document.body.appendChild(chatContainer);
  }

  /**
   * Attach event listeners
   */
  function attachEventListeners() {
    // Launcher button click - expand chat
    launcher.addEventListener('click', expandChat);

    // Minimize button click - collapse chat
    const minimizeButton = document.getElementById('canvas-ai-minimize');
    minimizeButton.addEventListener('click', collapseChat);
  }

  /**
   * Expand the chat window.
   *
   * @param {{persist?: boolean}} [options] - persist=false when restoring from
   *   saved preferences so we do not PATCH a value we just GET'd.
   */
  function expandChat(options) {
    if (isExpanded) return;

    isExpanded = true;
    launcher.classList.add('launcher-hidden');
    chatContainer.classList.remove('chat-collapsed');
    chatContainer.classList.add('chat-expanded');

    if (options?.persist !== false && window.canvasExtPreferences) {
      window.canvasExtPreferences.updatePreferences({ chatExpanded: true });
    }

    console.log('[Canvas AI] Chat expanded');
  }

  /**
   * Collapse the chat window back to launcher.
   *
   * @param {{persist?: boolean}} [options]
   */
  function collapseChat(options) {
    if (!isExpanded) return;

    isExpanded = false;
    chatContainer.classList.remove('chat-expanded');
    chatContainer.classList.add('chat-collapsed');
    launcher.classList.remove('launcher-hidden');

    if (options?.persist !== false && window.canvasExtPreferences) {
      window.canvasExtPreferences.updatePreferences({ chatExpanded: false });
    }

    console.log('[Canvas AI] Chat collapsed');
  }

  // Initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

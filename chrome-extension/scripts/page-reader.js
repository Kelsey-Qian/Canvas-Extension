/**
 * Page Reader - Extracts current Canvas page content
 * This content script reads the current page DOM and provides it to the chat iframe
 */

(function() {
  'use strict';

  /**
   * Extract readable text content from the current page
   * Focuses on main content areas and removes navigation/UI elements
   */
  function extractPageContent() {
    try {
      // Remove script, style, nav, footer elements from extraction
      const elementsToRemove = ['script', 'style', 'nav', 'footer', 'header', '.navigation', '#menu'];

      // Clone the body to avoid modifying the actual page
      const bodyClone = document.body.cloneNode(true);

      // Remove unwanted elements
      elementsToRemove.forEach(selector => {
        bodyClone.querySelectorAll(selector).forEach(el => el.remove());
      });

      // Try to find main content area (Canvas specific)
      const mainContent =
        bodyClone.querySelector('#content') ||
        bodyClone.querySelector('main') ||
        bodyClone.querySelector('[role="main"]') ||
        bodyClone;

      // Extract text content
      let text = mainContent.innerText || mainContent.textContent || '';

      // Clean up excessive whitespace
      text = text
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .join('\n');

      // Limit to 10000 characters to avoid overwhelming the LLM
      if (text.length > 10000) {
        text = text.substring(0, 10000) + '\n\n[Content truncated - page is longer]';
      }

      return text;
    } catch (error) {
      console.error('[Page Reader] Error extracting page content:', error);
      return 'Error extracting page content: ' + error.message;
    }
  }

  /**
   * Get metadata about the current page
   */
  function getPageMetadata() {
    return {
      url: window.location.href,
      title: document.title,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Listen for messages from chat iframe requesting page content
   */
  window.addEventListener('message', function(event) {
    // Security: only respond to messages from our extension
    if (event.data && event.data.type === 'REQUEST_PAGE_CONTENT') {
      console.log('[Page Reader] Received request for page content');

      const pageContent = extractPageContent();
      const metadata = getPageMetadata();

      // Send page content back to iframe
      event.source.postMessage({
        type: 'PAGE_CONTENT_RESPONSE',
        content: pageContent,
        metadata: metadata,
      }, event.origin);

      console.log('[Page Reader] Sent page content to iframe');
    }
  });

  console.log('[Page Reader] Initialized');
})();

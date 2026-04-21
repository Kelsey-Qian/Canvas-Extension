/**
 * Page Reader - Extracts current Canvas page content
 * This content script reads the current page DOM and provides it to the chat iframe
 */

(function() {
  'use strict';

  const PAGE_CONTENT_CACHE_TTL_MS = 15_000;
  let cachedPageExtraction = null;

  /**
   * Extract readable text content from the current page
   * Focuses on main content areas and removes navigation/UI elements
   */
  function extractPageContent() {
    try {
      // Remove script, style, nav, footer elements from extraction
      const elementsToRemove = ['script', 'style', 'nav', 'footer', 'header', '.navigation', '#menu'];

      // Prefer Canvas's main content container so we do not clone the full page
      // tree on every request.
      const sourceContent =
        document.querySelector('#content') ||
        document.querySelector('main') ||
        document.querySelector('[role="main"]') ||
        document.body;

      const contentClone = sourceContent.cloneNode(true);

      // Remove unwanted elements
      elementsToRemove.forEach(selector => {
        contentClone.querySelectorAll(selector).forEach(el => el.remove());
      });

      // Extract text content
      let text = contentClone.textContent || '';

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

  function getPageCacheKey() {
    return `${window.location.href}::${document.title}`;
  }

  function getPageContentSnapshot() {
    const cacheKey = getPageCacheKey();
    const cacheIsFresh =
      cachedPageExtraction &&
      cachedPageExtraction.cacheKey === cacheKey &&
      Date.now() - cachedPageExtraction.createdAt < PAGE_CONTENT_CACHE_TTL_MS;

    if (cacheIsFresh) {
      return {
        content: cachedPageExtraction.content,
        metadata: getPageMetadata(),
      };
    }

    const content = extractPageContent();
    cachedPageExtraction = {
      cacheKey,
      content,
      createdAt: Date.now(),
    };

    return {
      content,
      metadata: getPageMetadata(),
    };
  }

  /**
   * Listen for messages from chat iframe requesting page content
   */
  window.addEventListener('message', function(event) {
    // Security: only respond to messages from our extension
    if (event.data && event.data.type === 'REQUEST_PAGE_CONTENT') {
      console.log('[Page Reader] Received request for page content');

      // Defer extraction to the next task so the iframe can paint loading UI
      // before the DOM read runs.
      window.setTimeout(() => {
        const snapshot = getPageContentSnapshot();

        // Send page content back to iframe
        event.source.postMessage({
          type: 'PAGE_CONTENT_RESPONSE',
          content: snapshot.content,
          metadata: snapshot.metadata,
        }, event.origin);

        console.log('[Page Reader] Sent page content to iframe');
      }, 0);
    }
  });

  console.log('[Page Reader] Initialized');
})();

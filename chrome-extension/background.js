// background.js

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "getCanvasToken") {
    chrome.storage.sync.get(["canvasToken"], (result) => {
      sendResponse({ canvasToken: result.canvasToken || null });
    });

    if (message.type === "fetchCourses") {
      const token = message.token;
      chrome.storage.sync.get(["canvasToken"], (result) => {
        const token = result.canvasToken;
        if (!token) { sendResponse({ data: [] }); return; }

        fetch("https://canvas.wisc.edu/api/v1/courses?per_page=100&enrollment_state=active", {
          headers: {
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json"
          }
        })
          .then(r => r.json())
          .then(data => sendResponse({ data: Array.isArray(data) ? data : [] }))
          .catch(() => sendResponse({ data: [] }));
      });
    }
    return true; // Keeps the message channel open for async response
  }

  if (message.type === "fetchTodo") {
    const token = message.token;
    const initialUrl = "https://canvas.wisc.edu/api/v1/users/self/todo?per_page=100";

    // Start the recursive fetching process
    fetchAllPages(initialUrl, token)
      .then(allData => {
        sendResponse({ data: allData });
      })
      .catch(err => {
        console.error("Error fetching all Canvas To-Dos:", err);
        sendResponse({ data: [] });
      });

    return true; // Required for async sendResponse
  }
});

/**
 * Recursively fetches all pages of data from the Canvas API
 */
async function fetchAllPages(url, token, accumulatedData = []) {
  try {
    const response = await fetch(url, {
      headers: { 
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json"
      }
    });

    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);

    const data = await response.json();
    const newAccumulatedData = [...accumulatedData, ...data];

    // Check the 'Link' header for a "next" page
    const linkHeader = response.headers.get("Link");
    const nextUrl = getNextPageUrl(linkHeader);

    if (nextUrl) {
      // If there's a next page, fetch it and continue accumulating
      return fetchAllPages(nextUrl, token, newAccumulatedData);
    } else {
      // No more pages, return the full list
      return newAccumulatedData;
    }
  } catch (error) {
    console.error("Fetch error:", error);
    return accumulatedData; // Return whatever we managed to get before the error
  }
}

/**
 * Helper to parse the Canvas 'Link' header and find the 'rel="next"' URL
 */
function getNextPageUrl(linkHeader) {
  if (!linkHeader) return null;

  // The header looks like: <url1>; rel="current", <url2>; rel="next", <url3>; rel="first"
  const links = linkHeader.split(",");
  const nextLink = links.find(link => link.includes('rel="next"'));

  if (nextLink) {
    const match = nextLink.match(/<(.*)>/);
    return match ? match[1] : null;
  }

  return null;
}
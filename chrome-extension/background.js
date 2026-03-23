// background.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "getCanvasToken") {
    chrome.storage.sync.get(["canvasToken"], (result) => {
      sendResponse({ canvasToken: result.canvasToken || null });
    });
    return true; // async
  }

  if (message.type === "fetchTodo") {
    const token = message.token;
    fetch("https://canvas.wisc.edu/api/v1/users/self/todo", {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => sendResponse({ data }))
      .catch(err => {
        console.error("Error fetching Canvas To-Do:", err);
        sendResponse({ data: [] });
      });
    return true; // async response
  }
});
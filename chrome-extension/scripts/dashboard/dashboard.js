document.getElementById("saveBtn").addEventListener("click", () => {
  const token = document.getElementById("tokenInput").value.trim();
  if (!token) {
    document.getElementById("status").innerText = "Please enter a token!";
    return;
  }

  chrome.storage.sync.set({ canvasToken: token }, () => {
    document.getElementById("status").innerText = "Token saved!";
    console.log("Canvas token saved:", token);
  });
});
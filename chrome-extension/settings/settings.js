// Add button so user can insert developer token

// TODO add this appears as initial pop up when extension is loaded
document.getElementById("saveBtn").onclick = () => {

  const token = document.getElementById("tokenInput").value;

  chrome.storage.sync.set({
    canvasToken: token
  }, () => {
    alert("Token saved!");
  });

};
document.getElementById("saveBtn").onclick = () => {

  const token = document.getElementById("tokenInput").value;

  chrome.storage.sync.set({
    canvasToken: token
  }, () => {
    alert("Token saved!");
  });

};
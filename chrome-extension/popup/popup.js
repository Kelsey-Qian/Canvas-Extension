document.addEventListener("DOMContentLoaded", () => {
  const button = document.getElementById("ping-button");

  if (!button) {
    return;
  }

  button.addEventListener("click", () => {
    console.log("Canvas Extension popup ready");
  });
});

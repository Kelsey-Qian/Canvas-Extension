console.log("Canvas Extension content script loaded");

const REMINDER_API_BASE = "http://localhost:8080";
const ONBOARDING_DONE_KEY = "canvasExtensionOnboardingDone";

function getStorage(keys) {
  return new Promise((resolve) => chrome.storage.sync.get(keys, resolve));
}

function setStorage(values) {
  return new Promise((resolve) => chrome.storage.sync.set(values, resolve));
}

function buildReminderHeaders(token) {
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers["X-Canvas-Token"] = token;
  }
  return headers;
}

async function saveReminderInterval(offsetMinutes, token) {
  try {
    const ruleResponse = await fetch(`${REMINDER_API_BASE}/api/reminders/rules`, {
      headers: buildReminderHeaders(token)
    });
    if (!ruleResponse.ok) return;

    const rule = await ruleResponse.json();
    if (!rule?.id) return;

    await fetch(`${REMINDER_API_BASE}/api/reminders/rules/${rule.id}`, {
      method: "PATCH",
      headers: buildReminderHeaders(token),
      body: JSON.stringify({ offsetMinutes })
    });
  } catch (error) {
    console.log("Could not save reminder interval during onboarding.", error);
  }
}

function injectTopBanner() {
  const header = document.getElementById("dashboard_header_container");
  if (!header) {
    console.log("Dashboard header not found");
    return;
  }

  const banner = document.createElement("div");
  banner.id = "canvas-extension-banner";
  banner.textContent = "Canvas Extension Active";
  banner.style.backgroundColor = "#007BFF";
  banner.style.color = "white";
  banner.style.padding = "8px 15px";
  banner.style.fontWeight = "bold";
  banner.style.borderRadius = "4px";
  banner.style.marginBottom = "8px";
  banner.style.textAlign = "center";
  header.appendChild(banner);
}

function createOnboardingModal() {
  const overlay = document.createElement("div");
  overlay.id = "canvas-extension-onboarding-overlay";
  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.background = "rgba(0, 0, 0, 0.45)";
  overlay.style.zIndex = "2147483647";
  overlay.style.display = "flex";
  overlay.style.alignItems = "center";
  overlay.style.justifyContent = "center";

  const modal = document.createElement("div");
  modal.style.width = "420px";
  modal.style.maxWidth = "92vw";
  modal.style.maxHeight = "88vh";
  modal.style.overflowY = "auto";
  modal.style.background = "#fff";
  modal.style.borderRadius = "10px";
  modal.style.boxShadow = "0 16px 40px rgba(0, 0, 0, 0.25)";
  modal.style.padding = "20px";
  modal.style.fontFamily = "Arial, sans-serif";

  modal.innerHTML = `
    <h2 style="margin:0 0 12px;">Get Started</h2>
    <p style="margin:0 0 14px;color:#555;">Set up your extension preferences.</p>

    <label style="font-size:13px;font-weight:600;display:flex;align-items:center;gap:6px;margin-bottom:4px;">
      <span>Canvas API Token</span>
      <span
        title="You can request your personal Canvas API token under Canvas User Settings."
        style="display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:50%;border:1px solid #999;color:#666;font-size:10px;cursor:help;"
      >i</span>
    </label>
    <input id="ce-onboard-token" type="text" placeholder="Paste token here"
      style="width:100%;box-sizing:border-box;padding:8px;margin-bottom:12px;" />

    <label style="font-size:13px;font-weight:600;display:block;margin-bottom:4px;">Reminder Interval</label>
    <select id="ce-onboard-interval" style="width:100%;box-sizing:border-box;padding:8px;margin-bottom:12px;">
      <option value="15">15 minutes</option>
      <option value="30">30 minutes</option>
      <option value="60">1 hour</option>
      <option value="1440">1 day</option>
    </select>

    <div id="ce-onboard-status" style="font-size:12px;color:#c0392b;min-height:16px;margin-bottom:10px;"></div>
    <button id="ce-onboard-submit" type="button"
      style="width:100%;padding:10px;border:none;border-radius:6px;background:#1d9e75;color:#fff;font-weight:600;cursor:pointer;">
      Get Started
    </button>
  `;

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  return overlay;
}

async function maybeShowOnboarding() {
  const stored = await getStorage([ONBOARDING_DONE_KEY, "canvasToken"]);
  if (stored[ONBOARDING_DONE_KEY]) return;

  const overlay = createOnboardingModal();
  const tokenInput = overlay.querySelector("#ce-onboard-token");
  const intervalSelect = overlay.querySelector("#ce-onboard-interval");
  const status = overlay.querySelector("#ce-onboard-status");
  const submit = overlay.querySelector("#ce-onboard-submit");

  tokenInput.value = stored.canvasToken || "";
  tokenInput.focus();

  submit.addEventListener("click", async () => {
    const token = tokenInput.value.trim();
    if (!token) {
      status.textContent = "Please enter your Canvas API token.";
      tokenInput.focus();
      return;
    }

    submit.disabled = true;
    submit.textContent = "Saving...";
    status.textContent = "";

    try {
      await setStorage({ canvasToken: token });
      await saveReminderInterval(parseInt(intervalSelect.value, 10), token);
      await setStorage({ [ONBOARDING_DONE_KEY]: true });
      window.location.reload();
    } catch (error) {
      console.log("Onboarding save failed.", error);
      const httpMatch = error && error.message
        ? String(error.message).match(/HTTP\s+(\d{3})/i)
        : null;
      const detail = httpMatch ? ` (HTTP ${httpMatch[1]})` : "";
      status.textContent = `Could not save setup. Please try again.${detail}`;
      submit.disabled = false;
      submit.textContent = "Get Started";
    }
  });
}

window.addEventListener("load", async () => {
  injectTopBanner();
  await maybeShowOnboarding();
});



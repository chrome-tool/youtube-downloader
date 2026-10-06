const DEFAULT_SETTINGS = {
  instanceUrl: "",
  apiKey: ""
};

const instanceUrlInput = document.getElementById("instanceUrl");
const apiKeyInput = document.getElementById("apiKey");
const statusEl = document.getElementById("status");

function normalizeInstanceUrl(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

async function loadSettings() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  const settings = { ...DEFAULT_SETTINGS, ...stored };
  instanceUrlInput.value = settings.instanceUrl;
  apiKeyInput.value = settings.apiKey || "";
}

async function saveSettings() {
  const next = {
    instanceUrl: normalizeInstanceUrl(instanceUrlInput.value),
    apiKey: apiKeyInput.value.trim()
  };

  await chrome.storage.sync.set(next);
  statusEl.textContent = "已保存设置";
}

async function resetSettings() {
  await chrome.storage.sync.set(DEFAULT_SETTINGS);
  instanceUrlInput.value = DEFAULT_SETTINGS.instanceUrl;
  apiKeyInput.value = DEFAULT_SETTINGS.apiKey;
  statusEl.textContent = "已恢复默认设置";
}

document.getElementById("saveBtn").addEventListener("click", saveSettings);
document.getElementById("resetBtn").addEventListener("click", resetSettings);

loadSettings().catch(() => {
  statusEl.textContent = "未能读取设置";
});

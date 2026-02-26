"use strict";

const ROOT_ID = "yt-downloader-root";
const TOAST_ID = "yt-downloader-toast";

function isWatchPage() {
  return window.location.pathname === "/watch" && new URLSearchParams(window.location.search).has("v");
}

function showToast(message, type = "info") {
  let toast = document.getElementById(TOAST_ID);
  if (!toast) {
    toast = document.createElement("div");
    toast.id = TOAST_ID;
    toast.className = "yt-downloader-toast";
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.remove("is-error", "is-success", "is-show");
  toast.classList.add(type === "error" ? "is-error" : "is-success");

  requestAnimationFrame(() => {
    toast.classList.add("is-show");
  });

  window.clearTimeout(showToast._timer);
  showToast._timer = window.setTimeout(() => {
    toast.classList.remove("is-show");
  }, 2400);
}

async function onDownloadClick(button, select) {
  button.disabled = true;
  showToast("正在请求下载...", "success");

  try {
    const response = await chrome.runtime.sendMessage({
      type: "download-youtube",
      payload: {
        url: window.location.href,
        quality: select.value
      }
    });

    if (!response || !response.ok) {
      throw new Error(response?.error || "下载失败");
    }

    showToast("已触发下载，请查看浏览器下载列表。", "success");
  } catch (error) {
    showToast(error.message || "下载失败", "error");
  } finally {
    button.disabled = false;
  }
}

function createUi() {
  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.className = "yt-downloader-root";

  const quality = document.createElement("select");
  quality.className = "yt-downloader-quality";
  ["1080", "720", "480", "360"].forEach((q) => {
    const option = document.createElement("option");
    option.value = q;
    option.textContent = `${q}p`;
    if (q === "720") {
      option.selected = true;
    }
    quality.appendChild(option);
  });

  const button = document.createElement("button");
  button.className = "yt-downloader-button";
  button.textContent = "下载视频";

  button.addEventListener("click", () => onDownloadClick(button, quality));

  root.appendChild(quality);
  root.appendChild(button);

  return root;
}

function mountUi() {
  const existing = document.getElementById(ROOT_ID);
  const actionsContainer = document.querySelector("#top-level-buttons-computed");

  if (!isWatchPage() || !actionsContainer) {
    if (existing) {
      existing.remove();
    }
    return;
  }

  if (!existing) {
    actionsContainer.appendChild(createUi());
  }
}

const observer = new MutationObserver(() => {
  mountUi();
});

observer.observe(document.documentElement, {
  childList: true,
  subtree: true
});

document.addEventListener("yt-navigate-finish", mountUi);
window.addEventListener("popstate", mountUi);
setInterval(mountUi, 1200);
mountUi();

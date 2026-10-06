import { mountDownloaderUI } from "./ui.js";

const observer = new MutationObserver(() => {
  mountDownloaderUI();
});

observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
});

document.addEventListener("yt-navigate-finish", mountDownloaderUI);
window.addEventListener("popstate", mountDownloaderUI);
window.addEventListener("load", mountDownloaderUI);

mountDownloaderUI();

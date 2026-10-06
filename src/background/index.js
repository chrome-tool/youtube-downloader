import { getFilenameFromVideoUrl, requestDownloadLink } from "../shared/downloader.js";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "download-youtube") {
    return;
  }

  (async () => {
    try {
      const { url, quality } = message.payload || {};

      if (!url) {
        throw new Error("缺少视频链接");
      }

      const directUrl = await requestDownloadLink(url, quality);
      const filename = `${getFilenameFromVideoUrl(url)}.mp4`;
      const downloadId = await chrome.downloads.download({
        url: directUrl,
        filename,
        saveAs: true
      });

      if (typeof downloadId !== "number") {
        throw new Error("浏览器没有返回下载任务 ID");
      }

      sendResponse({ ok: true });
    } catch (error) {
      sendResponse({ ok: false, error: error.message || "下载失败" });
    }
  })();

  return true;
});

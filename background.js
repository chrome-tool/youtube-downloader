"use strict";

const DEFAULT_SETTINGS = {
  instanceUrl: "",
  quality: "720",
  apiKey: ""
};

function getFilenameFromVideoUrl(url, fallback = "youtube-video") {
  try {
    const parsed = new URL(url);
    const videoId = parsed.searchParams.get("v");
    if (videoId) {
      return `youtube-${videoId}`;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function normalizeInstanceUrl(instanceUrl) {
  const value = String(instanceUrl || "").trim();
  return value.replace(/\/+$/, "");
}

function toNumber(value, fallback = 0) {
  const n = Number.parseInt(String(value || ""), 10);
  return Number.isFinite(n) ? n : fallback;
}

function pickUrlFromPicker(picker, targetQuality) {
  if (!Array.isArray(picker)) {
    return "";
  }

  const target = toNumber(targetQuality, 720);
  const candidates = picker
    .filter((item) => item && typeof item.url === "string" && item.url)
    .map((item) => {
      const quality = toNumber(item.quality || item.vQuality || item.height, 0);
      const distance = quality > 0 ? Math.abs(quality - target) : 9999;
      return { item, quality, distance };
    })
    .sort((a, b) => a.distance - b.distance || b.quality - a.quality);

  return candidates[0]?.item?.url || "";
}

function pickUrlFromTunnel(tunnel) {
  if (!Array.isArray(tunnel)) {
    return "";
  }
  const first = tunnel.find((item) => item && typeof item.url === "string" && item.url);
  return first?.url || "";
}

function extractDirectUrl(data, targetQuality) {
  if (!data || typeof data !== "object") {
    return "";
  }

  if (typeof data.url === "string" && data.url) {
    return data.url;
  }

  if (data.status === "picker") {
    return pickUrlFromPicker(data.picker, targetQuality);
  }

  if (data.status === "tunnel" || data.status === "redirect") {
    return typeof data.url === "string" ? data.url : "";
  }

  if (data.status === "local-processing") {
    return pickUrlFromTunnel(data.tunnel);
  }

  return "";
}

async function parseErrorResponse(response) {
  let data;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  const code = data?.error?.code || data?.code || "";
  const text = data?.text || data?.error?.context || data?.error?.message || "";
  const combined = [code, text].filter(Boolean).join(" | ");

  if (response.status === 400 || response.status === 401 || response.status === 403) {
    if (combined.includes("auth") || combined.includes("jwt") || combined.includes("api")) {
      return "当前实例需要认证。请在扩展弹窗中设置正确的 instanceUrl 和 apiKey，或者切换到支持匿名访问的实例。";
    }
    if (code || text) {
      return `下载接口返回 ${response.status}：${combined}`;
    }
    return `下载接口返回 ${response.status}：请求参数或认证信息不被当前实例接受。`;
  }

  return text ? `下载接口请求失败 (${response.status})：${text}` : `下载接口请求失败 (${response.status})`;
}

function isLocalInstance(instanceUrl) {
  return instanceUrl.startsWith("http://127.0.0.1") || instanceUrl.startsWith("http://localhost");
}

function buildRequestVariants(videoUrl, targetQuality) {
  const modern = {
    url: videoUrl,
    youtubeVideoCodec: "h264",
    videoQuality: targetQuality,
    filenameStyle: "basic",
    downloadMode: "auto",
    audioOnly: false
  };

  const legacy = {
    url: videoUrl,
    vCodec: "h264",
    vQuality: targetQuality,
    filenameStyle: "basic",
    isAudioOnly: false
  };

  return [
    { path: "/", body: modern },
    { path: "/api/json", body: modern },
    { path: "/api/json", body: legacy },
    { path: "/", body: legacy }
  ];
}

async function getSettings() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    instanceUrl: normalizeInstanceUrl(stored.instanceUrl || DEFAULT_SETTINGS.instanceUrl)
  };
}

async function requestDownloadLink(videoUrl, quality) {
  const settings = await getSettings();

  if (!settings.instanceUrl) {
    throw new Error("未配置下载实例。请打开扩展弹窗，设置有效的 instanceUrl 和 apiKey。 ");
  }

  const targetQuality = quality || settings.quality;
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json"
  };

  if (settings.apiKey) {
    headers.Authorization = `Api-Key ${settings.apiKey}`;
    headers["x-api-key"] = settings.apiKey;
  }

  const variants = buildRequestVariants(videoUrl, targetQuality);
  const errors = [];

  for (const variant of variants) {
    const endpoint = `${settings.instanceUrl}${variant.path}`;
    let response;

    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(variant.body)
      });
    } catch (error) {
      errors.push(`无法连接 ${endpoint}`);
      continue;
    }

    if (!response.ok) {
      const errorMessage = await parseErrorResponse(response);
      errors.push(`${endpoint} -> ${errorMessage}`);
      continue;
    }

    const data = await response.json();
    const directUrl = extractDirectUrl(data, targetQuality);
    if (directUrl) {
      return directUrl;
    }

    if (data?.status === "local-processing") {
      throw new Error("实例返回 local-processing：请改用支持直链输出的实例或调整实例配置。");
    }

    errors.push(`${endpoint} -> ${data?.text || "未返回可下载链接"}`);
  }

  if (isLocalInstance(settings.instanceUrl)) {
    throw new Error("本地下载 API 不可用。请先运行 docker compose up -d，并确认 127.0.0.1:9000 可访问。");
  }

  throw new Error(errors[0] || "所有下载接口尝试均失败。");
}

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

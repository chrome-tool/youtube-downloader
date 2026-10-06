import {
  DEFAULT_SETTINGS,
  isLocalInstance,
  normalizeInstanceUrl,
} from "./config.js";

export function getFilenameFromVideoUrl(url, fallback = "youtube-video") {
  try {
    const parsed = new URL(url);
    const videoId = parsed.searchParams.get("v");
    return videoId ? `youtube-${videoId}` : fallback;
  } catch {
    return fallback;
  }
}

export function toNumber(value, fallback = 0) {
  const parsed = Number.parseInt(String(value || ""), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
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

  const first = tunnel.find(
    (item) => item && typeof item.url === "string" && item.url,
  );
  return first?.url || "";
}

export function extractDirectUrl(data, targetQuality) {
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
  let payload;

  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const code = payload?.error?.code || payload?.code || "";
  const text =
    payload?.text || payload?.error?.context || payload?.error?.message || "";

  if (response.status === 400) {
    if (code || text) {
      return `下载接口返回 400：${code || text}`;
    }
    return "下载接口返回 400：请求参数不被当前实例接受。";
  }

  return text
    ? `下载接口请求失败 (${response.status})：${text}`
    : `下载接口请求失败 (${response.status})`;
}

function buildRequestVariants(videoUrl, targetQuality) {
  const modern = {
    url: videoUrl,
    youtubeVideoCodec: "h264",
    videoQuality: targetQuality,
    filenameStyle: "basic",
    downloadMode: "auto",
    audioOnly: false,
  };

  const legacy = {
    url: videoUrl,
    vCodec: "h264",
    vQuality: targetQuality,
    filenameStyle: "basic",
    isAudioOnly: false,
  };

  return [
    { path: "/", body: modern },
    { path: "/api/json", body: modern },
    { path: "/api/json", body: legacy },
    { path: "/", body: legacy },
  ];
}

export async function getSettings() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));

  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    instanceUrl: normalizeInstanceUrl(
      stored.instanceUrl || DEFAULT_SETTINGS.instanceUrl,
    ),
  };
}

export async function requestDownloadLink(videoUrl, quality) {
  const settings = await getSettings();
  const targetQuality = quality || settings.quality;
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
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
        body: JSON.stringify(variant.body),
      });
    } catch {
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
      throw new Error(
        "实例返回 local-processing：请改用支持直链输出的实例或调整实例配置。",
      );
    }

    errors.push(`${endpoint} -> ${data?.text || "未返回可下载链接"}`);
  }

  if (isLocalInstance(settings.instanceUrl)) {
    throw new Error(
      "本地下载 API 不可用。请先运行 docker compose up -d，并确认 127.0.0.1:9000 可访问。",
    );
  }

  throw new Error(errors[0] || "所有下载接口尝试均失败。");
}

export const DEFAULT_SETTINGS = {
  instanceUrl: "https://api.cobalt.tools",
  quality: "720",
  apiKey: "",
};

export const QUALITY_OPTIONS = ["1080", "720", "480", "360"];

export function normalizeInstanceUrl(instanceUrl) {
  return (instanceUrl || DEFAULT_SETTINGS.instanceUrl).replace(/\/+$/, "");
}

export function isLocalInstance(instanceUrl) {
  return (
    instanceUrl.startsWith("http://127.0.0.1") ||
    instanceUrl.startsWith("http://localhost")
  );
}

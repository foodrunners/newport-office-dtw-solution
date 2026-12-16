export const DEFAULT_LOOPBACK_TIMEOUT_MS = 5000;

const WINDOWS_RESERVED_FILENAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const INVALID_FILENAME_CHAR = /[<>:"/\\|?*]/;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function isAllowedJsonContentType(
  header: string | null,
  allowed: readonly string[] = ["application/json"],
): boolean {
  if (!header) return false;
  const mediaType = header.split(";", 1)[0]?.trim().toLowerCase();
  if (!mediaType) return false;
  return allowed.includes(mediaType);
}

export function validateDownloadFilename(filename: string): boolean {
  if (typeof filename !== "string") return false;
  if (filename.length === 0 || filename.length > 180) return false;
  if (filename !== filename.trim()) return false;
  if (filename === "." || filename === ".." || filename.includes("..")) return false;
  if (filename.startsWith(".") || filename.endsWith(".")) return false;
  if (hasControlChar(filename) || INVALID_FILENAME_CHAR.test(filename)) return false;
  if (WINDOWS_RESERVED_FILENAME.test(filename)) return false;
  return true;
}

export type FetchLocalJsonOptions = Readonly<{
  signal?: AbortSignal;
  timeoutMs?: number;
  allowedContentTypes?: readonly string[];
  fetchFn?: typeof fetch;
}>;

export async function fetchLocalJson(
  url: string,
  options: FetchLocalJsonOptions = {},
): Promise<unknown> {
  if (options === null || typeof options !== "object" || Array.isArray(options)) {
    throw new Error("Invalid fetch options");
  }
  if (
    typeof url !== "string" ||
    !url.startsWith("/") ||
    url.startsWith("//") ||
    url.includes("\\") ||
    url.includes("#") ||
    hasControlChar(url) ||
    /\s/.test(url)
  ) {
    throw new Error("Local API URL must be a valid same-origin relative path");
  }
  const {
    signal,
    timeoutMs = DEFAULT_LOOPBACK_TIMEOUT_MS,
    allowedContentTypes = ["application/json"],
    fetchFn = fetch,
  } = options;
  const safeTimeoutMs =
    typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? Math.min(timeoutMs, 60_000)
      : DEFAULT_LOOPBACK_TIMEOUT_MS;
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), safeTimeoutMs);
  try {
    const response = await fetchFn(url, {
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`Local API returned ${response.status}`);
    }
    if (!isAllowedJsonContentType(response.headers.get("content-type"), allowedContentTypes)) {
      throw new Error("Local API returned unexpected Content-Type");
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }
}

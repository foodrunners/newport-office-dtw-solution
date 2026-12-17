import { once } from "node:events";
import { lstat, open } from "node:fs/promises";
import { createServer, type RequestListener, type Server } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  isCanonicalUtcMs,
  mappingByPoint,
  scenarioById,
  type HistorianScenarioId,
} from "./historian.ts";
import { openHistorianStore, type OpenStoreOptions } from "./historian-store.ts";
import {
  evaluateGreenMarkEvidence,
  greenMarkIndicators,
  greenMarkProbes,
  greenMarkSummary,
  type GreenMarkIndicatorId,
  type GreenMarkProbeId,
} from "./green-mark.ts";
import { buildBimGisSummary } from "./ifc-crosswalk.ts";
import { maintenanceSummary } from "./investigation.ts";
import { parseCanonicalUtc } from "./observation.ts";
import { register } from "./register.ts";
import {
  CHANGI_TERMINALS,
  changiScenarios,
  changiTransportSummary,
  evaluateChangiScenario,
  type ChangiTerminal,
  type TransportMode,
  type TransportScenarioId,
} from "./transport.ts";

const validChangiModes = new Set<TransportMode>(["rail", "road"]);
const changiScenarioById = new Map(changiScenarios.map((s) => [s.id, s]));
const validChangiTerminals = new Set<ChangiTerminal>(CHANGI_TERMINALS.map((t) => t.id));
const validGreenMarkIndicators = new Set<GreenMarkIndicatorId>(greenMarkIndicators.map((i) => i.id));
const validGreenMarkProbes = new Set<GreenMarkProbeId>(greenMarkProbes.map((p) => p.id));

const API_CSP = "default-src 'none'; frame-ancestors 'none'";
const DOC_CSP =
  "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src blob: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=()";
const MAX_REQUEST_URL_LENGTH = 2048;
const MAX_STUDY_HTML_BYTES = 16 * 1024 * 1024;
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

export async function readStudyHtml(
  htmlPath: string | URL,
  maxBytes = MAX_STUDY_HTML_BYTES,
): Promise<string> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error("Study HTML byte limit must be a positive integer.");
  }
  let targetPath: string;
  if (htmlPath instanceof URL) {
    if (htmlPath.protocol !== "file:") {
      throw new Error("Study HTML URL must use the file: URL scheme.");
    }
    targetPath = fileURLToPath(htmlPath);
  } else if (typeof htmlPath === "string" && htmlPath.trim().length > 0) {
    targetPath = htmlPath;
  } else {
    throw new Error("Study HTML path must be a non-empty file path.");
  }
  const linkInfo = await lstat(targetPath);
  if (linkInfo.isSymbolicLink() || !linkInfo.isFile()) {
    throw new Error("Study HTML path must be a regular file, not a symlink or directory.");
  }
  let raw: Buffer;
  const handle = await open(targetPath, "r");
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new Error("Study HTML path must be a regular file, not a symlink or directory.");
    }
    if (info.size === 0) {
      throw new Error("Study HTML file is empty.");
    }
    if (info.size > maxBytes) {
      throw new Error(`Study HTML size (${info.size} bytes) exceeds allowed limit (${maxBytes}).`);
    }
    raw = await handle.readFile();
  } finally {
    await handle.close();
  }
  if (raw.byteLength === 0) {
    throw new Error("Study HTML file is empty.");
  }
  if (raw.byteLength > maxBytes) {
    throw new Error(`Study HTML size (${raw.byteLength} bytes) exceeds allowed limit (${maxBytes}).`);
  }
  if (raw.byteLength >= 3 && raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) {
    throw new Error("Study HTML must not start with a UTF-8 BOM.");
  }
  let html: string;
  try {
    html = UTF8_DECODER.decode(raw);
  } catch {
    throw new Error("Study HTML must be valid UTF-8.");
  }
  if (html.includes("\0")) {
    throw new Error("Study HTML must not contain NUL bytes.");
  }
  if (!html.includes("<head>")) {
    throw new Error("Study HTML must include a <head> element for local loopback metadata.");
  }
  return html;
}

function validateRawRequestTarget(
  rawUrl: string,
): "uri-too-long" | "invalid-request-target" | "malformed-percent-encoding" | null {
  if (rawUrl.length > MAX_REQUEST_URL_LENGTH) return "uri-too-long";
  if (!rawUrl.startsWith("/") || rawUrl.startsWith("//") || rawUrl.startsWith("/\\")) {
    return "invalid-request-target";
  }
  for (let i = 0; i < rawUrl.length; i += 1) {
    const code = rawUrl.charCodeAt(i);
    if (code <= 0x20 || code >= 0x7f) return "invalid-request-target";
  }
  if (rawUrl.includes("#") || /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(rawUrl)) {
    return "invalid-request-target";
  }

  const qIndex = rawUrl.indexOf("?");
  const rawPath = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
  const rawQuery = qIndex === -1 ? "" : rawUrl.slice(qIndex + 1);

  if (
    rawPath.includes("\\") ||
    rawPath.includes("//") ||
    /(^|\/)\.\.?(\/|$)/.test(rawPath) ||
    /%(?:2e|2f|5c)/i.test(rawPath)
  ) {
    return "invalid-request-target";
  }
  try {
    decodeURIComponent(rawPath);
  } catch {
    return "malformed-percent-encoding";
  }
  if (rawQuery.length > 0) {
    for (const part of rawQuery.split("&")) {
      try {
        decodeURIComponent(part.replace(/\+/g, " "));
      } catch {
        return "malformed-percent-encoding";
      }
    }
  }
  return null;
}

function parseClockParam(raw: string | null): number | undefined | null {
  if (raw === null) return undefined;
  if (/^(?:0|[1-9]\d{0,14})$/.test(raw)) {
    const num = Number(raw);
    return isCanonicalUtcMs(num) ? num : null;
  }
  const parsed = parseCanonicalUtc(raw);
  return parsed !== undefined && isCanonicalUtcMs(parsed) ? parsed : null;
}

function validateQueryParams(
  params: URLSearchParams,
  allowed: ReadonlySet<string>,
): "unexpected-parameter" | "duplicate-parameter" | null {
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (!allowed.has(key)) return "unexpected-parameter";
    if (seen.has(key)) return "duplicate-parameter";
    seen.add(key);
  }
  return null;
}

// A fixed, public-study snapshot, not a general static file server or control gateway.
export async function start(html: string, storeOptions?: OpenStoreOptions) {
  if (typeof html !== "string") {
    throw new Error("Study HTML must be a string.");
  }
  if (html.length === 0) {
    throw new Error("Study HTML file is empty.");
  }
  const byteLength = Buffer.byteLength(html, "utf8");
  if (byteLength > MAX_STUDY_HTML_BYTES) {
    throw new Error(
      `Study HTML size (${byteLength} bytes) exceeds allowed limit (${MAX_STUDY_HTML_BYTES}).`,
    );
  }
  if (html.startsWith("\uFEFF")) {
    throw new Error("Study HTML must not start with a UTF-8 BOM.");
  }
  if (html.includes("\0")) {
    throw new Error("Study HTML must not contain NUL bytes.");
  }
  if (!html.includes("<head>")) {
    throw new Error("Study HTML must include a <head> element for local loopback metadata.");
  }
  const store = await openHistorianStore(storeOptions);
  const page = html.replace("<head>", () => '<head><meta name="newport-local" content="v1">');
  const geo = JSON.stringify(register);
  const catalogJson = JSON.stringify(store.catalog());
  const bimGisSummaryJson = JSON.stringify(buildBimGisSummary());
  const maintenanceSummaryJson = JSON.stringify(maintenanceSummary());
  const greenMarkSummaryJson = JSON.stringify(greenMarkSummary());
  const changiSummaryJson = JSON.stringify(changiTransportSummary());

  const handleRequest: RequestListener = (req, res) => {
    const host = `127.0.0.1:${req.socket.localPort}`;
    const rawUrl = req.url ?? "/";
    const isApiRequest = /^\/api(?:\/|\?|#|$)/.test(rawUrl);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Vary", "Origin, Sec-Fetch-Site");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Permissions-Policy", PERMISSIONS_POLICY);
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", API_CSP);

    const send = (
      status: number,
      contentType?: string,
      body?: string,
      extraHeaders?: Record<string, string>,
    ) => {
      const headers: Record<string, string> = { ...extraHeaders };
      if (contentType) headers["Content-Type"] = contentType;
      headers["Content-Length"] = body !== undefined ? String(Buffer.byteLength(body, "utf8")) : "0";
      res.writeHead(status, headers);
      res.end(req.method === "HEAD" ? undefined : body);
    };
    const sendError = (status: number, code: string, extraHeaders?: Record<string, string>) => {
      if (isApiRequest) {
        send(status, "application/json; charset=utf-8", JSON.stringify({ error: code }), extraHeaders);
        return;
      }
      send(status, undefined, undefined, extraHeaders);
    };

    try {
      const secFetchSite = req.headers["sec-fetch-site"];
      if (
        req.headers.host !== host ||
        (req.headers.origin !== undefined && req.headers.origin !== `http://${host}`) ||
        (secFetchSite !== undefined && secFetchSite !== "same-origin" && secFetchSite !== "none")
      ) {
        sendError(403, "forbidden");
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        sendError(405, "method-not-allowed", { Allow: "GET, HEAD" });
        return;
      }
      if (req.headers.expect !== undefined) {
        sendError(417, "expectation-failed");
        return;
      }
      const rawContentLength = req.headers["content-length"];
      const hasTransferEncoding = req.headers["transfer-encoding"] !== undefined;
      const nonZeroContentLength =
        rawContentLength !== undefined &&
        (Array.isArray(rawContentLength) || !/^0+$/.test(rawContentLength.trim()));
      if (hasTransferEncoding || nonZeroContentLength) {
        sendError(400, "unexpected-request-body");
        return;
      }

      const targetError = validateRawRequestTarget(rawUrl);
      if (targetError) {
        sendError(targetError === "uri-too-long" ? 414 : 400, targetError);
        return;
      }
      let url: URL;
      try {
        url = new URL(rawUrl, `http://${host}`);
        if (url.origin !== `http://${host}`) {
          sendError(400, "invalid-request-target");
          return;
        }
      } catch {
        sendError(400, "invalid-request-target");
        return;
      }
      const qIndex = rawUrl.indexOf("?");
      if (
        isApiRequest &&
        qIndex !== -1 &&
        (url.search === "" || rawUrl.slice(qIndex + 1).split("&").some((part) => part.length === 0))
      ) {
        send(400, "application/json; charset=utf-8", JSON.stringify({ error: "unexpected-parameter" }));
        return;
      }

      const sendStaticApi = (contentType: string, body: string) => {
        if (url.search !== "") {
          send(400, "application/json; charset=utf-8", JSON.stringify({ error: "unexpected-parameter" }));
          return;
        }
        send(200, contentType, body);
      };

      if (url.pathname === "/" || url.pathname === "/index.html") {
        res.setHeader("Content-Security-Policy", DOC_CSP);
        send(200, "text/html; charset=utf-8", page);
      } else if (url.pathname === "/api/v1/services.geojson") {
        sendStaticApi("application/geo+json; charset=utf-8", geo);
      } else if (url.pathname === "/api/v1/bim-gis/summary") {
        sendStaticApi("application/json; charset=utf-8", bimGisSummaryJson);
      } else if (url.pathname === "/api/v1/investigation/maintenance") {
        sendStaticApi("application/json; charset=utf-8", maintenanceSummaryJson);
      } else if (url.pathname === "/api/v1/green-mark/summary") {
        if (url.search === "") {
          send(200, "application/json; charset=utf-8", greenMarkSummaryJson);
        } else {
          const paramError = validateQueryParams(
            url.searchParams,
            new Set(["indicator", "probe"]),
          );
          if (paramError) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ error: paramError }));
            return;
          }
          const rawIndicator = url.searchParams.get("indicator") ?? "iaq";
          const rawProbe = url.searchParams.get("probe") ?? "unconnected";
          if (
            !validGreenMarkIndicators.has(rawIndicator as GreenMarkIndicatorId) ||
            !validGreenMarkProbes.has(rawProbe as GreenMarkProbeId)
          ) {
            send(
              400,
              "application/json; charset=utf-8",
              JSON.stringify({ error: "invalid-green-mark-parameter" }),
            );
            return;
          }
          const payload = evaluateGreenMarkEvidence(
            rawIndicator as GreenMarkIndicatorId,
            rawProbe as GreenMarkProbeId,
          );
          send(200, "application/json; charset=utf-8", JSON.stringify(payload));
        }
      } else if (url.pathname === "/api/v1/transport/changi") {
        if (url.search === "") {
          send(200, "application/json; charset=utf-8", changiSummaryJson);
        } else {
          const paramError = validateQueryParams(
            url.searchParams,
            new Set(["mode", "scenario", "terminal"]),
          );
          if (paramError) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ error: paramError }));
            return;
          }
          const rawMode = url.searchParams.get("mode") ?? "rail";
          const rawScenario = url.searchParams.get("scenario") ?? "unconnected";
          const rawTerminal = url.searchParams.get("terminal") ?? "T3";
          const scenarioMeta = changiScenarioById.get(rawScenario as TransportScenarioId);
          if (
            !validChangiModes.has(rawMode as TransportMode) ||
            !scenarioMeta ||
            !validChangiTerminals.has(rawTerminal as ChangiTerminal)
          ) {
            send(
              400,
              "application/json; charset=utf-8",
              JSON.stringify({ error: "invalid-transport-parameter" }),
            );
            return;
          }
          if (!scenarioMeta.appliesTo.includes(rawMode as TransportMode)) {
            send(
              400,
              "application/json; charset=utf-8",
              JSON.stringify({ error: "incompatible-mode-scenario" }),
            );
            return;
          }
          const payload = evaluateChangiScenario(
            rawMode as TransportMode,
            rawScenario as TransportScenarioId,
            rawTerminal as ChangiTerminal,
          );
          send(200, "application/json; charset=utf-8", JSON.stringify(payload));
        }
      } else if (url.pathname === "/api/v1/historian/scenarios") {
        sendStaticApi("application/json; charset=utf-8", catalogJson);
      } else if (url.pathname === "/api/v1/historian/points") {
        const paramError = validateQueryParams(
          url.searchParams,
          new Set(["scenario", "point", "at"]),
        );
        if (paramError) {
          send(400, "application/json; charset=utf-8", JSON.stringify({ error: paramError }));
          return;
        }
        const scenarioParam = url.searchParams.get("scenario");
        const pointParam = url.searchParams.get("point");
        if (!scenarioParam || !pointParam) {
          send(400, "application/json; charset=utf-8", JSON.stringify({ error: "missing-scenario-or-point" }));
          return;
        }
        if (!scenarioById.has(scenarioParam as HistorianScenarioId) || !mappingByPoint.has(pointParam)) {
          send(404, "application/json; charset=utf-8", JSON.stringify({ error: "unknown-scenario-or-point" }));
          return;
        }
        const atParam = parseClockParam(url.searchParams.get("at"));
        if (atParam === null) {
          send(400, "application/json; charset=utf-8", JSON.stringify({ error: "invalid-at-clock" }));
          return;
        }
        const payload = store.readPoint(scenarioParam as HistorianScenarioId, pointParam, atParam);
        send(200, "application/json; charset=utf-8", JSON.stringify(payload));
      } else if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
        send(404, "application/json; charset=utf-8", JSON.stringify({ error: "not-found" }));
      } else {
        send(404);
      }
    } catch {
      if (!res.headersSent) sendError(500, "internal-error");
    }
  };
  const server = createServer(handleRequest);
  server.on("checkContinue", handleRequest);
  server.on("checkExpectation", handleRequest);
  server.on("upgrade", (_req, socket) => {
    if (!socket.writable) {
      socket.destroy();
      return;
    }
    socket.end(
      "HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
    );
  });
  server.on("connect", (_req, socket) => {
    if (!socket.writable) {
      socket.destroy();
      return;
    }
    socket.end(
      "HTTP/1.1 405 Method Not Allowed\r\nAllow: GET, HEAD\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
    );
  });
  server.on("clientError", (err: NodeJS.ErrnoException, socket) => {
    if (err.code === "ECONNRESET" || !socket.writable) {
      socket.destroy();
      return;
    }
    const status =
      err.code === "HPE_HEADER_OVERFLOW"
        ? "431 Request Header Fields Too Large"
        : "400 Bad Request";
    socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  });
  server.maxHeadersCount = 64;
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("No loopback port allocated");
  }
  return { server, url: `http://127.0.0.1:${address.port}/`, store };
}

export function isCliEntrypoint(
  argv1: string | undefined,
  moduleUrl: string = import.meta.url,
  platform: string = process.platform,
): boolean {
  if (typeof argv1 !== "string" || argv1.trim().length === 0 || typeof moduleUrl !== "string") {
    return false;
  }
  try {
    const modUrl = new URL(moduleUrl);
    if (modUrl.protocol !== "file:") return false;
    const argHref = pathToFileURL(resolve(argv1)).href;
    const modHref = modUrl.href;
    return platform === "win32"
      ? argHref.toLowerCase() === modHref.toLowerCase()
      : argHref === modHref;
  } catch {
    return false;
  }
}

export type RunCliOptions = Readonly<{
  htmlPath?: string | URL;
  storeOptions?: OpenStoreOptions;
  stdout?: (chunk: string) => void;
  stderr?: (message: string, error: unknown) => void;
  registerSignals?: boolean;
}>;

export async function runCli(
  options: RunCliOptions = {},
): Promise<{ server: Server; url: string; stop: () => void } | null> {
  const defaultStderr = (message: string, error: unknown) => {
    console.error(message, error);
  };
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    defaultStderr(
      "Cannot serve the study. Run npm run check before npm start.",
      new Error("CLI options must be a plain object."),
    );
    return null;
  }
  const {
    htmlPath = new URL("../../dist/index.html", import.meta.url),
    storeOptions,
    stdout: rawStdout,
    stderr: rawStderr,
    registerSignals = true,
  } = options;
  const stderr = typeof rawStderr === "function" ? rawStderr : defaultStderr;
  const stdout =
    rawStdout === undefined
      ? (chunk: string) => {
          process.stdout.write(chunk);
        }
      : rawStdout;
  let stop: (() => void) | undefined;
  try {
    if (typeof stdout !== "function") {
      throw new Error("CLI stdout callback must be a function.");
    }
    const html = await readStudyHtml(htmlPath);
    const { server, url } = await start(html, storeOptions);
    let stopped = false;
    const close = () => {
      if (stopped) return;
      stopped = true;
      if (registerSignals) {
        process.off("SIGINT", close);
        process.off("SIGTERM", close);
      }
      server.close();
      server.closeIdleConnections();
    };
    stop = close;
    if (registerSignals) {
      process.once("SIGINT", close);
      process.once("SIGTERM", close);
    }
    stdout(`${url}\n`);
    return { server, url, stop: close };
  } catch (error) {
    stop?.();
    stderr("Cannot serve the study. Run npm run check before npm start.", error);
    return null;
  }
}

if (isCliEntrypoint(process.argv[1], import.meta.url)) {
  const started = await runCli();
  if (!started) process.exitCode = 1;
}

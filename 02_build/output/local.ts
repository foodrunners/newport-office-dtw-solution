import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import {
  mappingByPoint,
  scenarioById,
  type HistorianScenarioId,
} from "./historian.ts";
import { openHistorianStore, type OpenStoreOptions } from "./historian-store.ts";
import { validateRegisterGeometry } from "./geometry-validation.ts";
import { greenMarkSummary } from "./green-mark.ts";
import { ifcCrosswalkSummary } from "./ifc-crosswalk.ts";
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
const validChangiScenarios = new Set<TransportScenarioId>(changiScenarios.map((s) => s.id));
const validChangiTerminals = new Set<ChangiTerminal>(CHANGI_TERMINALS.map((t) => t.id));

function parseClockParam(raw: string | null): number | undefined | null {
  if (raw === null) return undefined;
  if (/^\d{1,15}$/.test(raw)) {
    const num = Number(raw);
    return Number.isSafeInteger(num) ? num : null;
  }
  const parsed = parseCanonicalUtc(raw);
  return parsed === undefined ? null : parsed;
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
  const store = await openHistorianStore(storeOptions);
  const page = html.replace("<head>", '<head><meta name="newport-local" content="v1">');
  const geo = JSON.stringify(register);
  const catalogJson = JSON.stringify(store.catalog());
  const bimGisSummaryJson = JSON.stringify({
    schema: "newport.bim-gis-summary.v1",
    provenance: "synthetic-study",
    geometry: validateRegisterGeometry(register),
    ifcCrosswalk: ifcCrosswalkSummary(),
  });
  const maintenanceSummaryJson = JSON.stringify(maintenanceSummary());
  const greenMarkSummaryJson = JSON.stringify(greenMarkSummary());
  const changiSummaryJson = JSON.stringify(changiTransportSummary());

  const server = createServer((req, res) => {
    const host = `127.0.0.1:${req.socket.localPort}`;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (req.headers.host !== host || (req.headers.origin !== undefined && req.headers.origin !== `http://${host}`)) {
      res.writeHead(403).end();
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    const send = (status: number, contentType?: string, body?: string) => {
      if (contentType) {
        res.writeHead(status, { "Content-Type": contentType });
      } else {
        res.writeHead(status);
      }
      res.end(req.method === "HEAD" ? undefined : body);
    };

    let url: URL;
    try {
      url = new URL(req.url ?? "/", `http://${host}`);
    } catch {
      send(400);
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
      send(200, "text/html; charset=utf-8", page);
    } else if (url.pathname === "/api/v1/services.geojson") {
      sendStaticApi("application/geo+json; charset=utf-8", geo);
    } else if (url.pathname === "/api/v1/bim-gis/summary") {
      sendStaticApi("application/json; charset=utf-8", bimGisSummaryJson);
    } else if (url.pathname === "/api/v1/investigation/maintenance") {
      sendStaticApi("application/json; charset=utf-8", maintenanceSummaryJson);
    } else if (url.pathname === "/api/v1/green-mark/summary") {
      sendStaticApi("application/json; charset=utf-8", greenMarkSummaryJson);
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
        if (
          !validChangiModes.has(rawMode as TransportMode) ||
          !validChangiScenarios.has(rawScenario as TransportScenarioId) ||
          !validChangiTerminals.has(rawTerminal as ChangiTerminal)
        ) {
          send(
            400,
            "application/json; charset=utf-8",
            JSON.stringify({ error: "invalid-transport-parameter" }),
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
    } else {
      send(404);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("No loopback port allocated");
  }
  return { server, url: `http://127.0.0.1:${address.port}/`, store };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const html = await readFile(new URL("../../dist/index.html", import.meta.url), "utf8");
    const { url } = await start(html);
    process.stdout.write(`${url}\n`);
  } catch (error) {
    console.error("Cannot serve the study. Run npm run check before npm start.", error);
    process.exitCode = 1;
  }
}

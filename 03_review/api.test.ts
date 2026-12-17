import assert from "node:assert/strict";
import { start } from "../02_build/output/local.ts";
import { request } from "node:http";
import test from "node:test";
import { register } from "../02_build/output/register.ts";

test("loopback serves only the local app and reviewed, read-only GeoJSON", async (t) => {

  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => { server.close(); });
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.match(await (await fetch(url)).text(), /newport-local/);
  const api = `${url}api/v1/services.geojson`;
  const response = await fetch(api);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-type") ?? "", /^application\/geo\+json/);
  assert.deepEqual(await response.json(), register);
  assert.equal((await fetch(`${url}package.json`)).status, 404);
  assert.equal((await fetch(api, { method: "POST" })).status, 405);
  assert.equal((await fetch(api, { headers: { Origin: "https://example.org" } })).status, 403);
  const status = await new Promise((resolve, reject) => {
    request(api, { headers: { Host: "example.org" } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).on("error", reject).end();
  });
  assert.equal(status, 403);
});

test("loopback exposes read-only versioned historian endpoints agreeing with offline scenarios and rejecting bad requests", async (t) => {
  const { readScenarioHistory, historianScenarios } = await import("../02_build/output/historian.ts");
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });

  const catRes = await fetch(`${url}api/v1/historian/scenarios`);
  assert.equal(catRes.status, 200);
  assert.equal(catRes.headers.get("cache-control"), "no-store");
  assert.match(catRes.headers.get("content-type") ?? "", /^application\/json/);
  const catalog = (await catRes.json()) as { schema: string; provenance: string; storage: string; scenarios: unknown[] };
  assert.equal(catalog.schema, "newport.historian-catalog.v1");
  assert.equal(catalog.provenance, "synthetic-fixture");
  assert.equal(catalog.storage, "local-ndjson");
  assert.equal(catalog.scenarios.length, historianScenarios.length);

  const recoveryAt = historianScenarios[0].defaultAt;
  const pointUrl = `${url}api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&at=${recoveryAt}`;
  const pointRes = await fetch(pointUrl);
  assert.equal(pointRes.status, 200);
  assert.deepEqual(await pointRes.json(), readScenarioHistory("recovery", "L08-IAQ.CO2", recoveryAt));

  // Read-only, strict origin/host, and strict parameter validation
  assert.equal((await fetch(pointUrl, { method: "POST" })).status, 405);
  assert.equal((await fetch(pointUrl, { headers: { Origin: "https://example.org" } })).status, 403);
  assert.equal((await fetch(`${url}api/v1/historian/points?scenario=unknown&point=L08-IAQ.CO2`)).status, 404);
  assert.equal((await fetch(`${url}api/v1/historian/points?scenario=recovery&point=L99-FAKE.CO2`)).status, 404);
  assert.equal((await fetch(`${url}api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&at=not-a-date`)).status, 400);
  assert.equal((await fetch(`${url}api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&extra=1`)).status, 400);
});

test("loopback historian survives server restart and clean rebuild on a disposable .local store", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { historianScenarios } = await import("../02_build/output/historian.ts");

  const dir = await mkdtemp(resolve(process.cwd(), ".local", "api-historian-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const at = historianScenarios[0].defaultAt;
  const query = `api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&at=${at}`;

  const first = await start("<head></head><body>test</body>", { dir, filename: "restart.ndjson" });
  const firstPayload = await (await fetch(`${first.url}${query}`)).json();
  const firstHash = first.store.sha256;
  first.server.close();

  const second = await start("<head></head><body>test</body>", { dir, filename: "restart.ndjson" });
  t.after(() => {
    second.server.close();
  });
  const secondPayload = await (await fetch(`${second.url}${query}`)).json();
  assert.equal(second.store.sha256, firstHash);
  assert.deepEqual(secondPayload, firstPayload);
  second.server.close();

  const rebuilt = await start("<head></head><body>test</body>", { dir, filename: "restart.ndjson", rebuild: true });
  t.after(() => {
    rebuilt.server.close();
  });
  const rebuiltPayload = await (await fetch(`${rebuilt.url}${query}`)).json();
  assert.equal(rebuilt.store.sha256, firstHash);
  assert.deepEqual(rebuiltPayload, firstPayload);
});

test("loopback exposes read-only BIM/GIS geometry validation and synthetic IFC crosswalk summary", async (t) => {
  const { validateRegisterGeometry } = await import("../02_build/output/geometry-validation.ts");
  const { ifcCrosswalkSummary } = await import("../02_build/output/ifc-crosswalk.ts");
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });

  const api = `${url}api/v1/bim-gis/summary`;
  const res = await fetch(api);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = (await res.json()) as { schema: string; geometry: unknown; ifcCrosswalk: unknown };
  assert.equal(body.schema, "newport.bim-gis-summary.v1");
  assert.deepEqual(body.geometry, validateRegisterGeometry(register));
  assert.deepEqual(body.ifcCrosswalk, ifcCrosswalkSummary());
  assert.equal((await fetch(api, { method: "POST" })).status, 405);
  assert.equal((await fetch(api, { headers: { Origin: "https://example.org" } })).status, 403);
});

test("loopback exposes read-only synthetic maintenance history and rejects write/dispatch/ack methods", async (t) => {
  const { maintenanceSummary } = await import("../02_build/output/investigation.ts");
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });

  const api = `${url}api/v1/investigation/maintenance`;
  const res = await fetch(api);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = (await res.json()) as {
    schema: string;
    readOnly: boolean;
    autoDispatch: boolean;
    acknowledgementEnabled: boolean;
  };
  assert.equal(body.schema, "newport.maintenance-log.v1");
  assert.equal(body.readOnly, true);
  assert.equal(body.autoDispatch, false);
  assert.equal(body.acknowledgementEnabled, false);
  assert.deepEqual(body, maintenanceSummary());
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.equal((await fetch(api, { method })).status, 405);
  }
  assert.equal((await fetch(api, { headers: { Origin: "https://example.org" } })).status, 403);
});

test("loopback exposes read-only Green Mark readiness summary without certification claims", async (t) => {
  const { greenMarkSummary } = await import("../02_build/output/green-mark.ts");
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });

  const api = `${url}api/v1/green-mark/summary`;
  const res = await fetch(api);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = (await res.json()) as {
    schema: string;
    certificationClaim: boolean;
    qualifiedForVerification: boolean;
    indicatorCount: number;
  };
  assert.equal(body.schema, "newport.green-mark-summary.v1");
  assert.equal(body.certificationClaim, false);
  assert.equal(body.qualifiedForVerification, false);
  assert.equal(body.indicatorCount, 10);
  assert.deepEqual(body, greenMarkSummary());
  assert.equal((await fetch(api, { method: "POST" })).status, 405);
  assert.equal((await fetch(api, { headers: { Origin: "https://example.org" } })).status, 403);
});

test("loopback exposes read-only Changi transport gates agreeing with offline evaluator and rejecting invalid params", async (t) => {
  const { changiTransportSummary, evaluateChangiScenario } = await import(
    "../02_build/output/transport.ts"
  );
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });

  const api = `${url}api/v1/transport/changi`;
  const summaryRes = await fetch(api);
  assert.equal(summaryRes.status, 200);
  assert.equal(summaryRes.headers.get("cache-control"), "no-store");
  const summary = (await summaryRes.json()) as {
    schema: string;
    liveFeedConnected: boolean;
    containsRealEta: boolean;
    containsObservedPositions: boolean;
    busExpansionDeferred: boolean;
  };
  assert.equal(summary.schema, "newport.changi-transport-summary.v1");
  assert.equal(summary.liveFeedConnected, false);
  assert.equal(summary.containsRealEta, false);
  assert.equal(summary.containsObservedPositions, false);
  assert.equal(summary.busExpansionDeferred, true);
  assert.deepEqual(summary, changiTransportSummary());

  // Parameterized fictional scenario readback matches offline evaluator identically
  const queryUrl = `${api}?mode=rail&scenario=rail-cancellation&terminal=T4`;
  const evalRes = await fetch(queryUrl);
  assert.equal(evalRes.status, 200);
  assert.deepEqual(
    await evalRes.json(),
    evaluateChangiScenario("rail", "rail-cancellation", "T4"),
  );

  // Fail closed on bad parameters, write methods and external origins
  assert.equal((await fetch(`${api}?mode=bus&scenario=unconnected&terminal=T3`)).status, 400);
  assert.equal((await fetch(`${api}?mode=rail&scenario=unknown&terminal=T3`)).status, 400);
  assert.equal((await fetch(`${api}?mode=rail&scenario=unconnected&terminal=T9`)).status, 400);
  assert.equal((await fetch(`${api}?mode=rail&extra=1`)).status, 400);
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.equal((await fetch(api, { method })).status, 405);
  }
  assert.equal((await fetch(api, { headers: { Origin: "https://example.org" } })).status, 403);
});

test("loopback rejects duplicate query params (HPP), unexpected params on parameterless routes and sets Referrer-Policy", async (t) => {
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });

  // Defense-in-depth Referrer-Policy on document and API routes
  const docRes = await fetch(url);
  assert.equal(docRes.headers.get("referrer-policy"), "no-referrer");
  const geoRes = await fetch(`${url}api/v1/services.geojson`);
  assert.equal(geoRes.headers.get("referrer-policy"), "no-referrer");

  // Duplicate query parameters (HTTP Parameter Pollution) fail closed with 400
  const dupTransport = await fetch(
    `${url}api/v1/transport/changi?mode=rail&mode=bus&scenario=unconnected&terminal=T3`,
  );
  assert.equal(dupTransport.status, 400);
  assert.deepEqual(await dupTransport.json(), { error: "duplicate-parameter" });

  const dupHistorian = await fetch(
    `${url}api/v1/historian/points?scenario=recovery&scenario=conflict&point=L08-IAQ.CO2`,
  );
  assert.equal(dupHistorian.status, 400);
  assert.deepEqual(await dupHistorian.json(), { error: "duplicate-parameter" });

  // Unexpected query parameters on parameterless API endpoints fail closed with 400
  for (const ep of [
    "api/v1/services.geojson",
    "api/v1/bim-gis/summary",
    "api/v1/investigation/maintenance",
    "api/v1/green-mark/summary",
    "api/v1/historian/scenarios",
  ]) {
    const bad = await fetch(`${url}${ep}?unexpected=1`);
    assert.equal(bad.status, 400, `Expected 400 for ${ep}?unexpected=1`);
    assert.deepEqual(await bad.json(), { error: "unexpected-parameter" });
  }
});

test("loopback rejects incompatible Changi mode/scenario pairs, cross-site Sec-Fetch-Site and returns Content-Length on HEAD", async (t) => {
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });

  // Cross-mode Changi scenarios fail closed with 400 incompatible-mode-scenario
  const roadWithRail = await fetch(
    `${url}api/v1/transport/changi?mode=road&scenario=rail-cancellation&terminal=T3`,
  );
  assert.equal(roadWithRail.status, 400);
  assert.deepEqual(await roadWithRail.json(), { error: "incompatible-mode-scenario" });

  const railWithRoad = await fetch(
    `${url}api/v1/transport/changi?mode=rail&scenario=road-missing-segment&terminal=T3`,
  );
  assert.equal(railWithRoad.status, 400);
  assert.deepEqual(await railWithRoad.json(), { error: "incompatible-mode-scenario" });

  // Fetch Metadata guard blocks cross-site and cross-port same-site requests even without Origin
  for (const site of ["cross-site", "same-site"]) {
    const blocked = await fetch(`${url}api/v1/services.geojson`, {
      headers: { "Sec-Fetch-Site": site },
    });
    assert.equal(blocked.status, 403, `Expected 403 for Sec-Fetch-Site: ${site}`);
  }
  for (const site of ["same-origin", "none"]) {
    const allowed = await fetch(`${url}api/v1/services.geojson`, {
      headers: { "Sec-Fetch-Site": site },
    });
    assert.equal(allowed.status, 200, `Expected 200 for Sec-Fetch-Site: ${site}`);
  }

  // HEAD returns exact Content-Length matching GET byte length with empty body
  for (const ep of ["", "api/v1/services.geojson", "api/v1/green-mark/summary"]) {
    const getRes = await fetch(`${url}${ep}`);
    const getBytes = Buffer.byteLength(await getRes.text(), "utf8");
    const headRes = await fetch(`${url}${ep}`, { method: "HEAD" });
    assert.equal(headRes.status, 200);
    assert.equal(Number(headRes.headers.get("content-length")), getBytes);
    assert.equal(await headRes.text(), "");
  }
});

test("loopback enforces canonical UTC clock bounds, structured JSON 404 on /api/* and defense-in-depth CSP", async (t) => {
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });

  // 15-digit ms value (> year 9999) would yield non-canonical "+033658-..." ISO strings and must fail closed
  const futureAt = await fetch(
    `${url}api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&at=999999999999999`,
  );
  assert.equal(futureAt.status, 400);
  assert.deepEqual(await futureAt.json(), { error: "invalid-at-clock" });

  // Unknown /api/* route returns structured JSON 404 while non-API 404 remains 404
  const unknownApi = await fetch(`${url}api/v1/does-not-exist`);
  assert.equal(unknownApi.status, 404);
  assert.match(unknownApi.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual(await unknownApi.json(), { error: "not-found" });

  // Strict CSP on API routes locks out script/framing; HTML locks connect-src to 'self' and frame-ancestors 'none'
  const apiRes = await fetch(`${url}api/v1/services.geojson`);
  assert.equal(
    apiRes.headers.get("content-security-policy"),
    "default-src 'none'; frame-ancestors 'none'",
  );
  const docRes = await fetch(url);
  const docCsp = docRes.headers.get("content-security-policy") ?? "";
  assert.match(docCsp, /connect-src 'self'/);
  assert.match(docCsp, /frame-ancestors 'none'/);
  assert.match(docCsp, /base-uri 'none'/);
  assert.match(docCsp, /object-src 'none'/);
});

test("loopback blocks protocol-relative request targets and serves validated parameterized Green Mark evaluations", async (t) => {
  const { evaluateGreenMarkEvidence } = await import("../02_build/output/green-mark.ts");
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });
  const parsedUrl = new URL(url);

  // Protocol-relative and backslash host-confusion paths must fail closed with 400 (never serve 200)
  for (const rawPath of ["//evil.example/", "//evil.example/api/v1/services.geojson", "/\\evil.example/"]) {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      request(
        {
          host: "127.0.0.1",
          port: Number(parsedUrl.port),
          path: rawPath,
          method: "GET",
          headers: { Host: parsedUrl.host },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      )
        .on("error", reject)
        .end();
    });
    assert.equal(status, 400, `Expected 400 for raw path ${rawPath}, got ${status}`);
  }

  // Parameterized Green Mark readiness evaluation agrees with offline evaluator
  const evalRes = await fetch(
    `${url}api/v1/green-mark/summary?indicator=eui&probe=incompatible-boundary`,
  );
  assert.equal(evalRes.status, 200);
  assert.equal(evalRes.headers.get("cache-control"), "no-store");
  assert.deepEqual(
    await evalRes.json(),
    evaluateGreenMarkEvidence("eui", "incompatible-boundary"),
  );

  // HPP duplicate, unexpected and invalid indicator/probe values fail closed with 400
  const dupGm = await fetch(
    `${url}api/v1/green-mark/summary?indicator=iaq&indicator=eui&probe=unconnected`,
  );
  assert.equal(dupGm.status, 400);
  assert.deepEqual(await dupGm.json(), { error: "duplicate-parameter" });

  const badInd = await fetch(`${url}api/v1/green-mark/summary?indicator=unknown&probe=unconnected`);
  assert.equal(badInd.status, 400);
  assert.deepEqual(await badInd.json(), { error: "invalid-green-mark-parameter" });

  const badProbe = await fetch(`${url}api/v1/green-mark/summary?indicator=iaq&probe=fake-probe`);
  assert.equal(badProbe.status, 400);
  assert.deepEqual(await badProbe.json(), { error: "invalid-green-mark-parameter" });
});

test("loopback rejects oversized URIs, dot-segment/encoded traversal, malformed percent-encoding and emits structured JSON API errors", async (t) => {
  const { server, url } = await start("<head></head><body>test</body>");
  t.after(() => {
    server.close();
  });
  const parsedUrl = new URL(url);
  const rawGet = (rawPath: string, headers: Record<string, string> = {}) =>
    new Promise<{ status: number | undefined; contentType: string | undefined; body: string }>(
      (resolve, reject) => {
        request(
          {
            host: "127.0.0.1",
            port: Number(parsedUrl.port),
            path: rawPath,
            method: "GET",
            headers: { Host: parsedUrl.host, ...headers },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (chunk: Buffer) => chunks.push(chunk));
            res.on("end", () =>
              resolve({
                status: res.statusCode,
                contentType: res.headers["content-type"],
                body: Buffer.concat(chunks).toString("utf8"),
              }),
            );
          },
        )
          .on("error", reject)
          .end();
      },
    );

  // Oversized URI (> 2048 bytes) fails closed with 414 + JSON error on /api/*
  const oversized = await rawGet(`/api/v1/services.geojson?pad=${"a".repeat(2100)}`);
  assert.equal(oversized.status, 414);
  assert.match(oversized.contentType ?? "", /^application\/json/);
  assert.deepEqual(JSON.parse(oversized.body), { error: "uri-too-long" });

  // Dot-segment traversal, encoded separators/dots and null bytes fail closed with 400
  for (const badTarget of [
    "/api/v1/../api/v1/services.geojson",
    "/api/v1/./services.geojson",
    "/api/v1/%2e%2e/api/v1/services.geojson",
    "/api/v1%2fservices.geojson",
    "/api/v1%5cservices.geojson",
    "/api/v1/services.geojson?x=%00",
  ]) {
    const res = await rawGet(badTarget);
    assert.equal(res.status, 400, `Expected 400 for ${badTarget}, got ${res.status}`);
    assert.match(res.contentType ?? "", /^application\/json/);
    assert.deepEqual(JSON.parse(res.body), { error: "invalid-request-target" });
  }

  // Malformed percent-encoding in pathname or query fails closed with 400 (never silently replaced)
  for (const badEncoding of [
    "/api/v1/historian/points?scenario=recovery&point=%ZZ",
    "/api/v1/historian/points?scenario=recovery&point=%E0%A4%A",
    "/api/v1/green-mark/summary?indicator=%ZZ&probe=unconnected",
    "/api/v1/%E0%A4%A",
  ]) {
    const res = await rawGet(badEncoding);
    assert.equal(res.status, 400, `Expected 400 for ${badEncoding}, got ${res.status}`);
    assert.match(res.contentType ?? "", /^application\/json/);
    assert.deepEqual(JSON.parse(res.body), { error: "malformed-percent-encoding" });
  }
  const nonApiBadEncoding = await rawGet("/%E0%A4%A");
  assert.equal(nonApiBadEncoding.status, 400);

  // Structured JSON errors on /api/* for 403 and 405 while keeping Allow header
  const forbidden = await fetch(`${url}api/v1/services.geojson`, {
    headers: { Origin: "https://example.org" },
  });
  assert.equal(forbidden.status, 403);
  assert.match(forbidden.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual(await forbidden.json(), { error: "forbidden" });

  const notAllowed = await fetch(`${url}api/v1/services.geojson`, { method: "POST" });
  assert.equal(notAllowed.status, 405);
  assert.equal(notAllowed.headers.get("allow"), "GET, HEAD");
  assert.match(notAllowed.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual(await notAllowed.json(), { error: "method-not-allowed" });
});

test("local server rejects fragments, encoded control chars, read-only request bodies, and configures loopback timeouts + Vary", async (t) => {
  const http = await import("node:http");
  const { start } = await import("../02_build/output/local.ts");
  const { server, url } = await start("<!doctype html><head></head><body>ok</body>");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });

  // Explicit tight loopback timeouts prevent slowloris / lingering sockets
  assert.ok(server.headersTimeout > 0 && server.headersTimeout <= 15_000);
  assert.ok(server.requestTimeout > 0 && server.requestTimeout <= 20_000);
  assert.ok(server.keepAliveTimeout > 0 && server.keepAliveTimeout <= 10_000);

  const parsed = new URL(url);
  const rawReq = (
    path: string,
    headers: Record<string, string> = {},
    body?: string,
  ): Promise<{ status: number; body: string; vary: string | undefined; contentType: string | undefined }> =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port: Number(parsed.port),
          method: "GET",
          path,
          headers: { Host: parsed.host, ...headers },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => {
            text += chunk;
          });
          res.on("end", () =>
            resolve({
              status: res.statusCode ?? 0,
              body: text,
              vary: typeof res.headers.vary === "string" ? res.headers.vary : undefined,
              contentType: res.headers["content-type"],
            }),
          );
        },
      );
      req.on("error", reject);
      if (body !== undefined) req.write(body);
      req.end();
    });

  // Fragment (#) and percent-encoded control chars (%0d, %0a, %09, %1f, %7f) fail closed with 400
  for (const badPath of [
    "/api/v1/services.geojson#?evil=1",
    "/api/v1/bim-gis/summary#frag",
    "/api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2%0d%0aX-Test:1",
    "/api/v1/green-mark/summary?indicator=iaq%09&probe=unconnected",
    "/api/v1/services.geojson?x=%7f",
  ]) {
    const res = await rawReq(badPath);
    assert.equal(res.status, 400, `Expected 400 for ${badPath}, got ${res.status}`);
    assert.match(res.contentType ?? "", /^application\/json/);
    assert.deepEqual(JSON.parse(res.body), { error: "invalid-request-target" });
  }

  // Non-empty Content-Length or Transfer-Encoding on read-only GET fails closed; Content-Length: 0 stays valid
  const withBody = await rawReq("/api/v1/services.geojson", { "Content-Length": "5" }, "hello");
  assert.equal(withBody.status, 400);
  assert.deepEqual(JSON.parse(withBody.body), { error: "unexpected-request-body" });

  const withChunked = await rawReq("/api/v1/services.geojson", { "Transfer-Encoding": "chunked" }, "");
  assert.equal(withChunked.status, 400);
  assert.deepEqual(JSON.parse(withChunked.body), { error: "unexpected-request-body" });

  const zeroLen = await rawReq("/api/v1/services.geojson", { "Content-Length": "0" });
  assert.equal(zeroLen.status, 200);
  assert.match(zeroLen.vary ?? "", /Origin/i);
  assert.match(zeroLen.vary ?? "", /Sec-Fetch-Site/i);
});

test("local server hardens /api exact path, bare query, double-slash, Expect header, isolation headers and <head> guard", async (t) => {
  const http = await import("node:http");
  const { start } = await import("../02_build/output/local.ts");

  // Missing <head> must fail closed instead of silently dropping the local-mode meta marker
  await assert.rejects(() => start("<body>no-head</body>"), /<head>/i);

  // Special regex replacement sequences ($&) in HTML must not corrupt document output
  const { server, url } = await start("<!doctype html><head></head><body>literal-$&-marker</body>");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const docRes = await fetch(url);
  assert.equal(docRes.status, 200);
  const docBody = await docRes.text();
  assert.match(docBody, /<meta name="newport-local" content="v1">/);
  assert.match(docBody, /literal-\$&-marker/);
  assert.equal(docRes.headers.get("cross-origin-opener-policy"), "same-origin");
  assert.match(docRes.headers.get("permissions-policy") ?? "", /camera=\(\)/);
  assert.match(docRes.headers.get("permissions-policy") ?? "", /geolocation=\(\)/);

  const apiOk = await fetch(`${url}api/v1/services.geojson`);
  assert.equal(apiOk.status, 200);
  assert.equal(apiOk.headers.get("cross-origin-opener-policy"), "same-origin");
  assert.match(apiOk.headers.get("permissions-policy") ?? "", /camera=\(\)/);

  // Exact /api returns structured JSON errors for 404 and 405
  const apiRootGet = await fetch(`${url}api`);
  assert.equal(apiRootGet.status, 404);
  assert.match(apiRootGet.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual(await apiRootGet.json(), { error: "not-found" });

  const apiRootPost = await fetch(`${url}api`, { method: "POST" });
  assert.equal(apiRootPost.status, 405);
  assert.equal(apiRootPost.headers.get("allow"), "GET, HEAD");
  assert.match(apiRootPost.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual(await apiRootPost.json(), { error: "method-not-allowed" });

  const parsed = new URL(url);
  const rawReq = (
    path: string,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: string; contentType: string | undefined; sawContinue: boolean }> =>
    new Promise((resolve, reject) => {
      let sawContinue = false;
      const req = http.request(
        {
          host: "127.0.0.1",
          port: Number(parsed.port),
          method: "GET",
          path,
          headers: { Host: parsed.host, ...headers },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => {
            text += chunk;
          });
          res.on("end", () =>
            resolve({
              status: res.statusCode ?? 0,
              body: text,
              contentType: res.headers["content-type"],
              sawContinue,
            }),
          );
        },
      );
      req.on("continue", () => {
        sawContinue = true;
      });
      req.on("error", reject);
      req.end();
    });

  // Bare trailing ? on API endpoints fails closed with 400 unexpected-parameter
  for (const bareQuery of [
    "/api/v1/services.geojson?",
    "/api/v1/green-mark/summary?",
    "/api/v1/transport/changi?",
  ]) {
    const res = await rawReq(bareQuery);
    assert.equal(res.status, 400, `Expected 400 for bare query ${bareQuery}, got ${res.status}`);
    assert.match(res.contentType ?? "", /^application\/json/);
    assert.deepEqual(JSON.parse(res.body), { error: "unexpected-parameter" });
  }

  // Consecutive slashes in pathname fail closed with 400 invalid-request-target
  const dblSlash = await rawReq("/api/v1//services.geojson");
  assert.equal(dblSlash.status, 400);
  assert.match(dblSlash.contentType ?? "", /^application\/json/);
  assert.deepEqual(JSON.parse(dblSlash.body), { error: "invalid-request-target" });

  // Expect: 100-continue and arbitrary Expect headers fail closed with 417 without emitting 100 Continue
  for (const expectVal of ["100-continue", "custom-expectation"]) {
    const res = await rawReq("/api/v1/services.geojson", { Expect: expectVal });
    assert.equal(res.sawContinue, false, `Must never emit 100 Continue for Expect: ${expectVal}`);
    assert.equal(res.status, 417, `Expected 417 for Expect: ${expectVal}, got ${res.status}`);
    assert.match(res.contentType ?? "", /^application\/json/);
    assert.deepEqual(JSON.parse(res.body), { error: "expectation-failed" });
  }
});

test("local server rejects dangling/empty query segments and sends Content-Length: 0 on empty non-API replies", async (t) => {
  const http = await import("node:http");
  const { start } = await import("../02_build/output/local.ts");
  const { server, url } = await start("<!doctype html><head></head><body>ok</body>");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const parsed = new URL(url);
  const rawReq = (
    path: string,
    method = "GET",
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: string; headers: Record<string, string | string[] | undefined> }> =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port: Number(parsed.port),
          method,
          path,
          headers: { Host: parsed.host, ...headers },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => {
            text += chunk;
          });
          res.on("end", () =>
            resolve({
              status: res.statusCode ?? 0,
              body: text,
              headers: res.headers,
            }),
          );
        },
      );
      req.on("error", reject);
      req.end();
    });

  // Dangling or consecutive '&' segments in API query strings must fail closed instead of silently passing URLSearchParams
  for (const malformedQuery of [
    "/api/v1/green-mark/summary?indicator=iaq&",
    "/api/v1/green-mark/summary?&indicator=iaq",
    "/api/v1/green-mark/summary?indicator=iaq&&probe=unconnected",
    "/api/v1/transport/changi?mode=rail&",
    "/api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&",
    "/api/v1/historian/points?scenario=recovery&&point=L08-IAQ.CO2",
  ]) {
    const res = await rawReq(malformedQuery);
    assert.equal(res.status, 400, `Expected 400 for ${malformedQuery}, got ${res.status}`);
    assert.match(String(res.headers["content-type"] ?? ""), /^application\/json/);
    assert.deepEqual(JSON.parse(res.body), { error: "unexpected-parameter" });
  }

  // Empty non-API error responses emit explicit Content-Length: 0 rather than Transfer-Encoding: chunked
  for (const [path, method, extraHeaders, expectedStatus] of [
    ["/does-not-exist", "GET", {}, 404],
    ["/", "POST", {}, 405],
    ["/", "GET", { Origin: "https://evil.example" }, 403],
  ] as const) {
    const res = await rawReq(path, method, extraHeaders);
    assert.equal(res.status, expectedStatus);
    assert.equal(res.body, "");
    assert.equal(res.headers["content-length"], "0", `Expected Content-Length: 0 for ${method} ${path}`);
    assert.equal(res.headers["transfer-encoding"], undefined);
  }
});

test("local server classifies /api#fragment as JSON API 400, rejects leading-zero numeric at clocks, and fails closed on HTTP Upgrade", async (t) => {
  const http = await import("node:http");
  const net = await import("node:net");
  const { start } = await import("../02_build/output/local.ts");
  const { server, url } = await start("<!doctype html><head></head><body>ok</body>");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const parsed = new URL(url);
  const rawReq = (
    path: string,
  ): Promise<{ status: number; body: string; contentType: string | undefined }> =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port: Number(parsed.port),
          method: "GET",
          path,
          headers: { Host: parsed.host },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => {
            text += chunk;
          });
          res.on("end", () =>
            resolve({
              status: res.statusCode ?? 0,
              body: text,
              contentType: res.headers["content-type"],
            }),
          );
        },
      );
      req.on("error", reject);
      req.end();
    });

  // /api#frag must be classified as API and return structured JSON 400
  const frag = await rawReq("/api#frag");
  assert.equal(frag.status, 400);
  assert.match(frag.contentType ?? "", /^application\/json/);
  assert.deepEqual(JSON.parse(frag.body), { error: "invalid-request-target" });

  // Leading-zero numeric timestamps (except exact "0") must fail closed with 400 invalid-at-clock
  for (const badAt of ["00", "0000", "01765587600000"]) {
    const res = await rawReq(
      `/api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&at=${badAt}`,
    );
    assert.equal(res.status, 400, `Expected 400 for at=${badAt}, got ${res.status}`);
    assert.match(res.contentType ?? "", /^application\/json/);
    assert.deepEqual(JSON.parse(res.body), { error: "invalid-at-clock" });
  }

  // Exact "0" remains a valid canonical non-negative epoch ms clock
  const zeroClock = await rawReq(
    "/api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&at=0",
  );
  assert.equal(zeroClock.status, 200);

  // HTTP Upgrade requests (e.g. WebSocket attempt) must fail closed with HTTP 426 Upgrade Required
  const upgradeReply = await new Promise<string>((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: Number(parsed.port) }, () => {
      socket.write(
        `GET /api/v1/services.geojson HTTP/1.1\r\nHost: ${parsed.host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
      );
    });
    let raw = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => {
      raw += chunk;
    });
    socket.on("end", () => resolve(raw));
    socket.on("error", reject);
  });
  assert.match(upgradeReply, /^HTTP\/1\.1 426 Upgrade Required\r\n/);
  assert.match(upgradeReply, /\r\nConnection: close\r\n/i);
  assert.match(upgradeReply, /\r\nContent-Length: 0\r\n/i);
});

test("local server fails closed on HTTP CONNECT, frames clientError cleanly and caps maxHeadersCount", async (t) => {
  const net = await import("node:net");
  const { start } = await import("../02_build/output/local.ts");
  const { server, url } = await start("<!doctype html><head></head><body>ok</body>");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  assert.equal(server.maxHeadersCount, 64);

  const parsed = new URL(url);
  const rawSocketReply = (payload: string): Promise<string> =>
    new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: "127.0.0.1", port: Number(parsed.port) }, () => {
        socket.write(payload);
      });
      let raw = "";
      socket.setEncoding("utf8");
      socket.on("data", (chunk) => {
        raw += chunk;
      });
      socket.on("end", () => resolve(raw));
      socket.on("error", reject);
    });

  // HTTP CONNECT tunnel attempts must fail closed with 405 Method Not Allowed
  const connectReply = await rawSocketReply(
    `CONNECT example.com:443 HTTP/1.1\r\nHost: ${parsed.host}\r\n\r\n`,
  );
  assert.match(connectReply, /^HTTP\/1\.1 405 Method Not Allowed\r\n/);
  assert.match(connectReply, /\r\nAllow: GET, HEAD\r\n/i);
  assert.match(connectReply, /\r\nConnection: close\r\n/i);
  assert.match(connectReply, /\r\nContent-Length: 0\r\n/i);

  // Malformed raw HTTP framing triggers explicit 400 Bad Request with Content-Length: 0
  const malformedReply = await rawSocketReply("NOT_HTTP_AT_ALL\r\n\r\n");
  assert.match(malformedReply, /^HTTP\/1\.1 400 Bad Request\r\n/);
  assert.match(malformedReply, /\r\nConnection: close\r\n/i);
  assert.match(malformedReply, /\r\nContent-Length: 0\r\n/i);

  // Non-writable sockets emitted on upgrade/connect destroy cleanly instead of writing to a closed socket
  for (const eventName of ["upgrade", "connect"] as const) {
    let ended = false;
    let destroyed = false;
    const fakeSocket = {
      writable: false,
      end: () => {
        ended = true;
      },
      destroy: () => {
        destroyed = true;
      },
    };
    server.emit(eventName, {}, fakeSocket, Buffer.alloc(0));
    assert.equal(ended, false, `${eventName} must not write to non-writable socket`);
    assert.equal(destroyed, true, `${eventName} must destroy non-writable socket`);
  }

  // Historian canonical ISO at= succeeds while non-canonical ISO (missing .000 or offset) fails closed
  const okIso = await fetch(
    `${url}api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&at=2026-12-13T01:03:05.000Z`,
  );
  assert.equal(okIso.status, 200);
  const okBody = (await okIso.json()) as { current: { state: string; value: number } };
  assert.equal(okBody.current.state, "accepted");
  assert.equal(okBody.current.value, 672);

  for (const badIso of ["2026-12-13T01:03:05Z", "2026-12-13T09:03:05.000+08:00"]) {
    const res = await fetch(
      `${url}api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&at=${encodeURIComponent(badIso)}`,
    );
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "invalid-at-clock");
  }
});

test("isCliEntrypoint normalizes Windows path casing and runCli handles startup, missing/invalid HTML, corrupt store, and idempotent shutdown", async (t) => {
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const mod = (await import("../02_build/output/local.ts")) as Record<string, unknown>;
  assert.equal(typeof mod.isCliEntrypoint, "function", "Expected isCliEntrypoint export");
  assert.equal(typeof mod.runCli, "function", "Expected runCli export");

  const isCliEntrypoint = mod.isCliEntrypoint as (
    argv1: string | undefined,
    moduleUrl: string,
    platform?: string,
  ) => boolean;
  const runCli = mod.runCli as (options?: {
    htmlPath?: string | URL;
    storeOptions?: { dir?: string; filename?: string; rebuild?: boolean };
    stdout?: (chunk: string) => void;
    stderr?: (message: string, error: unknown) => void;
    registerSignals?: boolean;
  }) => Promise<{ server: { close: () => void }; url: string; stop: () => void } | null>;

  // 1. Entrypoint detection: handles Windows drive/directory case variance while staying case-sensitive on POSIX
  const localTsAbs = resolve(process.cwd(), "02_build", "output", "local.ts");
  const canonicalUrl = pathToFileURL(localTsAbs).href;
  const upperPath = localTsAbs.replace(/02_build/, "02_BUILD");
  const lowerDrivePath = /^[A-Z]:/.test(localTsAbs)
    ? `${localTsAbs[0].toLowerCase()}${localTsAbs.slice(1)}`
    : upperPath;

  assert.equal(isCliEntrypoint(undefined, canonicalUrl, "win32"), false);
  assert.equal(isCliEntrypoint("", canonicalUrl, "win32"), false);
  assert.equal(isCliEntrypoint("02_build/output/local.ts", canonicalUrl, "win32"), true);
  assert.equal(isCliEntrypoint(lowerDrivePath, canonicalUrl, "win32"), true);
  assert.equal(isCliEntrypoint(upperPath, canonicalUrl, "win32"), true);
  assert.equal(isCliEntrypoint(upperPath, canonicalUrl, "linux"), false);
  assert.equal(isCliEntrypoint(resolve(process.cwd(), "02_build", "output", "main.tsx"), canonicalUrl, "win32"), false);

  const dir = await mkdtemp(resolve(process.cwd(), ".local", "cli-contract-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 2. Missing HTML fails closed with actionable stderr message and leaves no server running
  const missingOut: string[] = [];
  const missingErr: string[] = [];
  const missingRes = await runCli({
    htmlPath: resolve(dir, "does-not-exist.html"),
    storeOptions: { dir, filename: "cli.ndjson" },
    stdout: (chunk) => missingOut.push(chunk),
    stderr: (msg) => missingErr.push(msg),
    registerSignals: false,
  });
  assert.equal(missingRes, null);
  assert.equal(missingOut.length, 0);
  assert.equal(missingErr.length, 1);
  assert.match(missingErr[0], /Run npm run check before npm start/);

  // 3. HTML without <head> fails closed cleanly
  const noHeadPath = resolve(dir, "no-head.html");
  await writeFile(noHeadPath, "<body>missing head</body>", "utf8");
  const noHeadErr: string[] = [];
  const noHeadRes = await runCli({
    htmlPath: noHeadPath,
    storeOptions: { dir, filename: "cli.ndjson" },
    stdout: () => undefined,
    stderr: (msg) => noHeadErr.push(msg),
    registerSignals: false,
  });
  assert.equal(noHeadRes, null);
  assert.equal(noHeadErr.length, 1);
  assert.match(noHeadErr[0], /Run npm run check before npm start/);

  // 4. Corrupt disposable historian store fails closed cleanly
  const validHtmlPath = resolve(dir, "study.html");
  await writeFile(validHtmlPath, "<!doctype html><head></head><body>ok</body>", "utf8");
  await writeFile(resolve(dir, "corrupt.ndjson"), "{not-valid-json\n", "utf8");
  const corruptErr: string[] = [];
  const corruptRes = await runCli({
    htmlPath: validHtmlPath,
    storeOptions: { dir, filename: "corrupt.ndjson" },
    stdout: () => undefined,
    stderr: (msg) => corruptErr.push(msg),
    registerSignals: false,
  });
  assert.equal(corruptRes, null);
  assert.equal(corruptErr.length, 1);
  assert.match(corruptErr[0], /Run npm run check before npm start/);

  // 5. Valid HTML + clean disposable store prints loopback URL, serves app + API, and stops idempotently
  const okOut: string[] = [];
  const okErr: string[] = [];
  const started = await runCli({
    htmlPath: validHtmlPath,
    storeOptions: { dir, filename: "ok.ndjson", rebuild: true },
    stdout: (chunk) => okOut.push(chunk),
    stderr: (msg) => okErr.push(msg),
    registerSignals: false,
  });
  assert.ok(started, "Expected runCli to start cleanly with valid HTML");
  t.after(() => {
    started.stop();
  });
  assert.equal(okErr.length, 0);
  assert.equal(okOut.length, 1);
  assert.equal(okOut[0], `${started.url}\n`);
  assert.match(started.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);

  const docRes = await fetch(started.url);
  assert.equal(docRes.status, 200);
  assert.match(await docRes.text(), /newport-local/);

  const apiRes = await fetch(`${started.url}api/v1/services.geojson`);
  assert.equal(apiRes.status, 200);

  // Calling stop() repeatedly must not throw
  started.stop();
  started.stop();
});

test("readStudyHtml, start, and runCli fail closed on invalid UTF-8 bytes, UTF-8 BOM, oversized HTML, and non-string input", async (t) => {
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { readStudyHtml, runCli } = await import("../02_build/output/local.ts");

  const dir = await mkdtemp(resolve(process.cwd(), ".local", "cli-utf8-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 1. Non-string or BOM-prefixed HTML passed directly to start() fails closed
  await assert.rejects(() => start(null as unknown as string), /Study HTML/);
  await assert.rejects(() => start("\uFEFF<!doctype html><head></head><body>ok</body>"), /BOM/i);

  // 2. Corrupt invalid UTF-8 bytes in dist/index.html fail closed in readStudyHtml and runCli
  const invalidUtf8Path = resolve(dir, "invalid-utf8.html");
  await writeFile(
    invalidUtf8Path,
    Buffer.concat([
      Buffer.from("<!doctype html><head></head><body>", "utf8"),
      Buffer.from([0xff, 0xfe]),
      Buffer.from("</body>", "utf8"),
    ]),
  );
  await assert.rejects(() => readStudyHtml(invalidUtf8Path), /UTF-8/i);
  const invalidErr: string[] = [];
  assert.equal(
    await runCli({
      htmlPath: invalidUtf8Path,
      storeOptions: { dir, filename: "utf8.ndjson" },
      stdout: () => undefined,
      stderr: (msg) => invalidErr.push(msg),
      registerSignals: false,
    }),
    null,
  );
  assert.equal(invalidErr.length, 1);
  assert.match(invalidErr[0], /Run npm run check before npm start/);

  // 3. UTF-8 BOM-prefixed HTML file fails closed
  const bomPath = resolve(dir, "bom.html");
  await writeFile(
    bomPath,
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("<!doctype html><head></head><body>ok</body>", "utf8")]),
  );
  await assert.rejects(() => readStudyHtml(bomPath), /BOM/i);

  // 4. Oversized HTML exceeds safety cap and fails closed
  const bigPath = resolve(dir, "oversized.html");
  await writeFile(bigPath, "<!doctype html><head></head><body>ok</body>", "utf8");
  await assert.rejects(() => readStudyHtml(bigPath, 16), /size|large/i);

  // 5. Valid clean UTF-8 HTML succeeds
  const validText = await readStudyHtml(bigPath);
  assert.match(validText, /<head>/);
});

test("readStudyHtml and start enforce regular-file/symlink, non-file URL, safe-integer cap, NUL-byte, and size-cap guards", async (t) => {
  const { mkdtemp, rm, symlink, writeFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { readStudyHtml } = await import("../02_build/output/local.ts");

  const dir = await mkdtemp(resolve(process.cwd(), ".local", "cli-guards-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const validPath = resolve(dir, "valid.html");
  await writeFile(validPath, "<!doctype html><head></head><body>ok</body>", "utf8");

  // 1. Directory path fails closed with explicit regular-file error (not EISDIR read attempt)
  await assert.rejects(() => readStudyHtml(dir), /regular file/i);

  // 2. Symlink fails closed when the OS permits symlink creation (junction fallback on Windows)
  const linkPath = resolve(dir, "link.html");
  let symlinkCreated = false;
  try {
    await symlink(validPath, linkPath, "file");
    symlinkCreated = true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== "EPERM" && code !== "EACCES") throw err;
  }
  if (symlinkCreated) {
    await assert.rejects(() => readStudyHtml(linkPath), /regular file|symlink/i);
  }
  const dirLinkPath = resolve(dir, "dir-link");
  await symlink(dir, dirLinkPath, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(() => readStudyHtml(dirLinkPath), /regular file|symlink/i);

  // 3. Non-file URL and empty string fail closed
  await assert.rejects(() => readStudyHtml(new URL("https://example.com/index.html")), /file: URL/i);
  await assert.rejects(() => readStudyHtml(""), /Study HTML path/i);

  // 4. Invalid maxBytes values (0, negative, float, NaN, Infinity, unsafe integer) fail closed
  for (const badMax of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(() => readStudyHtml(validPath, badMax), /positive integer/i);
  }

  // 5. NUL byte in HTML file or direct start() payload fails closed
  const nulPath = resolve(dir, "nul.html");
  await writeFile(nulPath, "<!doctype html><head></head><body>bad\0byte</body>", "utf8");
  await assert.rejects(() => readStudyHtml(nulPath), /NUL/i);
  await assert.rejects(() => start("<!doctype html><head></head><body>bad\0byte</body>"), /NUL/i);

  // 6. Direct start() rejects oversized HTML exceeding the 16 MiB cap
  const oversized = `<!doctype html><head></head><body>${"a".repeat(16 * 1024 * 1024 + 1)}</body>`;
  await assert.rejects(() => start(oversized), /exceeds allowed limit|size/i);
});

test("runCli fails closed returning null without throwing on null, non-object, array, or malformed callback options", async () => {
  const { runCli } = await import("../02_build/output/local.ts");
  const origError = console.error;
  const logged: string[] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args.map(String).join(" "));
  };
  try {
    for (const badOpts of [null, "bad", 42, []]) {
      const result = await runCli(badOpts as unknown as Record<string, unknown>);
      assert.equal(result, null);
    }
    assert.equal(logged.length, 4);
    assert.ok(logged.every((line) => line.includes("Run npm run check before npm start")));
  } finally {
    console.error = origError;
  }

  // Malformed stdout/stderr callbacks fail closed safely without crashing runCli
  const errors: string[] = [];
  const resBadStdout = await runCli({
    htmlPath: "",
    stdout: "not-a-fn" as unknown as (chunk: string) => void,
    stderr: (msg) => errors.push(msg),
    registerSignals: false,
  });
  assert.equal(resBadStdout, null);
  assert.equal(errors.length, 1);
});

test("isCliEntrypoint fails closed on blank/non-string argv1 and non-file moduleUrl", async () => {
  const { resolve } = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const { isCliEntrypoint } = await import("../02_build/output/local.ts");

  assert.equal(isCliEntrypoint("   ", pathToFileURL(resolve("   ")).href, "win32"), false);
  assert.equal(isCliEntrypoint(123 as unknown as string, "file:///C:/repo/local.ts", "win32"), false);
  assert.equal(isCliEntrypoint("/repo/local.ts", "https://example.com/repo/local.ts", "linux"), false);
  assert.equal(isCliEntrypoint("/repo/local.ts", null as unknown as string, "linux"), false);
});

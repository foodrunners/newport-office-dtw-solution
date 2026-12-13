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

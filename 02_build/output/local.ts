import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { register } from "./register.ts";

// A fixed, public-study snapshot, not a general static file server or control gateway.
export async function start(html: string) {
  const page = html.replace("<head>", '<head><meta name="newport-local" content="v1">');
  const geo = JSON.stringify(register);
  const server = createServer((req, res) => {
    const host = `127.0.0.1:${req.socket.localPort}`;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    if (req.headers.host !== host || (req.headers.origin !== undefined && req.headers.origin !== `http://${host}`)) {
      res.writeHead(403).end();
    } else if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
    } else if (req.url === "/" || req.url === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
    } else if (req.url === "/api/v1/services.geojson") {
      res.writeHead(200, { "Content-Type": "application/geo+json; charset=utf-8" }).end(geo);
    } else {
      res.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("No loopback port allocated");
  }
  return { server, url: `http://127.0.0.1:${address.port}/` };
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

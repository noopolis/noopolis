// Serves the static build (dist/) the way the website serves the builder: plain files, a folder's index.html
// for its route, on a free port. For browser tests and the loading measurement.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

// NOOPOLIS_DIST serves another build folder, so parallel checkouts can test their own build.
const dist = process.env["NOOPOLIS_DIST"] ? path.resolve(process.env["NOOPOLIS_DIST"]) + path.sep : fileURLToPath(new URL("../dist/", import.meta.url));
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".avif": "image/avif", ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".txt": "text/plain" };

export interface StaticSite { origin: string; close(): Promise<void> }

export function serveDist(port = Number(process.env["NOOPOLIS_TEST_PORT"]) || 0): Promise<StaticSite> {
  if (!existsSync(path.join(dist, "index.html"))) throw Error("Build the builder first: pnpm build");
  const server = createServer((request, response) => {
    let file = path.join(dist, decodeURIComponent(new URL(request.url ?? "/", "http://site").pathname));
    if (!file.startsWith(dist)) return void response.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return void response.writeHead(404).end();
    response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(response);
  });
  return new Promise((done) => server.listen(port, "127.0.0.1", () => {
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    done({ origin: "http://127.0.0.1:" + port + "/", close: () => new Promise((closed) => server.close(() => closed())) });
  }));
}

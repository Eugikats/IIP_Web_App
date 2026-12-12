// Serves dist/ on a free port for local checks. With proxy set, /api goes to the real mock API.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg" };

export async function serve(proxy) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (proxy && url.pathname.startsWith("/api/")) {
      const headers = { ...req.headers };
      delete headers.host;
      delete headers.connection;
      delete headers.origin;
      delete headers.referer;
      const chunks = [];
      for await (const c of req) chunks.push(c);
      try {
        const answer = await fetch(proxy + req.url, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
        res.writeHead(answer.status, { "content-type": answer.headers.get("content-type") || "application/json" });
        return res.end(Buffer.from(await answer.arrayBuffer()));
      } catch {
        res.writeHead(502);
        return res.end();
      }
    }
    const file = path.join(here, "dist", decodeURIComponent(url.pathname).slice(1) || "index.html");
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import apiHandler from "./api/[...path].js";
import { attachOracleLiveUpgrade } from "./api/_lib/oracle-live.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY_BYTES = 12 * 1024 * 1024;

const ROUTES = new Map([
  ["/", "/HTML/index.html"],
  ["/index.html", "/HTML/index.html"],
  ["/map", "/HTML/map.html"],
  ["/map.html", "/HTML/map.html"],
  ["/gallery", "/HTML/gallery.html"],
  ["/gallery.html", "/HTML/gallery.html"],
  ["/upper-floors", "/HTML/gallery-and-sanctum.html"],
  ["/upper-floors.html", "/HTML/gallery-and-sanctum.html"],
  ["/gallery/otm", "/HTML/gallery-otm.html"],
  ["/gallery/otm.html", "/HTML/gallery-otm.html"],
  ["/gallery/otn", "/HTML/gallery.html"],
  ["/gallery/cleave", "/HTML/gallery-cleave.html"],
  ["/gallery/cleave.html", "/HTML/gallery-cleave.html"],
  ["/gallery/tape", "/HTML/gallery-tape.html"],
  ["/gallery/tape.html", "/HTML/gallery-tape.html"],
  ["/gallery/stuff", "/HTML/gallery.html"],
  ["/gallery/mix", "/HTML/gallery.html"],
  ["/gallery/handgag", "/HTML/gallery.html"],
  ["/gallery/blindfold", "/HTML/gallery.html"],
  ["/gallery/other", "/HTML/gallery.html"],
  ["/gallery/hall-of-fame", "/HTML/gallery.html"],
  ["/community", "/HTML/contact.html"],
  ["/village", "/HTML/index.html"],
  ["/village.html", "/HTML/index.html"],
  ["/forest", "/HTML/index.html"],
  ["/blackthorn-forest.html", "/HTML/index.html"],
  ["/shrine", "/HTML/index.html"],
  ["/sealed-shrine.html", "/HTML/index.html"],
  ["/profile", "/HTML/profile.html"],
  ["/profile.html", "/HTML/profile.html"],
  ["/oracle", "/HTML/oracle.html"],
  ["/oracle.html", "/HTML/oracle.html"],
  ["/contact", "/HTML/contact.html"],
  ["/contact.html", "/HTML/contact.html"],
  ["/admin", "/admin/admin.html"],
  ["/admin.html", "/admin/admin.html"]
]);

const MIME_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".gif", "image/gif"],
  [".avif", "image/avif"],
  [".ico", "image/x-icon"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
  [".ttf", "font/ttf"],
  [".mp4", "video/mp4"],
  [".webm", "video/webm"],
  [".mov", "video/quicktime"],
  [".mp3", "audio/mpeg"],
  [".ogg", "audio/ogg"],
  [".pdf", "application/pdf"],
  [".xml", "application/xml"],
  [".txt", "text/plain; charset=utf-8"]
]);

function sendJson(res, statusCode, payload, headers = {}) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(payload));
}

function adaptResponse(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    if (!res.headersSent) res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(payload));
    return res;
  };
  return res;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return undefined;

  const raw = Buffer.concat(chunks).toString("utf8");
  const contentType = String(req.headers["content-type"] || "").toLowerCase();
  if (contentType.includes("application/json") || contentType.includes("+json")) {
    try {
      return JSON.parse(raw);
    } catch {
      const error = new Error("Request body contains invalid JSON.");
      error.statusCode = 400;
      throw error;
    }
  }
  return raw;
}

async function handleApi(req, res, pathname) {
  try {
    const requestUrl = new URL(req.url || pathname, "http://localhost");
    req.query = Object.fromEntries(requestUrl.searchParams.entries());
    req.body = await readBody(req);
    await apiHandler(req, adaptResponse(res));
    if (!res.writableEnded) res.end();
  } catch (error) {
    console.error("API request failed:", pathname, error);
    if (!res.headersSent) {
      sendJson(res, error.statusCode || error.status || 500, {
        success: false,
        error: error.statusCode || error.status ? error.message : "The realm service encountered an error."
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
function resolveStaticPath(pathname) {
  let routed = ROUTES.get(pathname) || pathname;
  if (routed.startsWith("/vendor/three/")) {
    routed = "/node_modules/three/" + routed.slice("/vendor/three/".length);
  }
  let decoded;
  try {
    decoded = decodeURIComponent(routed);
  } catch {
    return null;
  }
  if (decoded.includes("\\0") || decoded.includes("\\\\")) return null;

  const relative = decoded.replace(/^\/+/, "");
  if (!relative || relative.split("/").some(part => part.startsWith("."))) return null;
  if (relative === "api" || relative.startsWith("api/")) return null;

  const absolute = path.resolve(ROOT, relative);
  if (!absolute.startsWith(ROOT + path.sep)) return null;
  return absolute;
}

async function handleStatic(req, res, pathname) {
  const filePath = resolveStaticPath(pathname);
  if (!filePath) return sendJson(res, 404, { error: "Not found." });

  let stat;
  try {
    stat = await fs.promises.stat(filePath);
    if (stat.isDirectory()) {
      const indexPath = path.join(filePath, "index.html");
      stat = await fs.promises.stat(indexPath);
      return streamFile(req, res, indexPath, stat);
    }
    if (!stat.isFile()) return sendJson(res, 404, { error: "Not found." });
  } catch {
    return sendJson(res, 404, { error: "Not found." });
  }
  return streamFile(req, res, filePath, stat);
}

function streamFile(req, res, filePath, stat) {
  const extension = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader("Content-Type", MIME_TYPES.get(extension) || "application/octet-stream");
  res.setHeader("Content-Length", stat.size);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (extension === ".html") res.setHeader("Cache-Control", "no-cache");
  else if (/[.-][a-f0-9]{8,}\./i.test(path.basename(filePath))) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  else res.setHeader("Cache-Control", "public, max-age=3600");

  if (req.method === "HEAD") return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) sendJson(res, 500, { error: "Unable to read file." });
    else res.destroy();
  });
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url || "/", "http://localhost");
  const pathname = requestUrl.pathname;

  if (req.method === "GET" && pathname === "/health") {
    return sendJson(res, 200, { status: "ok", service: "netherworlddomain" }, { "Cache-Control": "no-store" });
  }

  if (pathname.startsWith("/api/")) {
    return handleApi(req, res, pathname);
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  return handleStatic(req, res, pathname);
});

attachOracleLiveUpgrade(server);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Netherworld Domain server listening on port ${PORT}`);
});

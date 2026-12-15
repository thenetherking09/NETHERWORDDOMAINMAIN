import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const htmlFiles = [];
const cssFiles = [];
const jsFiles = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith(".html")) htmlFiles.push(full);
    else if (entry.name.endsWith(".css")) cssFiles.push(full);
    else if (/\.(?:js|mjs)$/.test(entry.name)) jsFiles.push(full);
  }
}
walk(path.join(ROOT, "HTML"));
walk(path.join(ROOT, "admin"));
walk(path.join(ROOT, "CSS"));
walk(path.join(ROOT, "JS"));

const aliases = new Set([
  "/", "/index.html", "/map", "/map.html", "/gallery", "/gallery.html",
  "/gallery/otm", "/gallery/otm.html", "/gallery/otn", "/gallery/cleave",
  "/gallery/cleave.html", "/gallery/tape", "/gallery/tape.html", "/gallery/stuff",
  "/gallery/mix", "/gallery/handgag", "/gallery/blindfold", "/gallery/other",
  "/gallery/hall-of-fame", "/community", "/profile", "/profile.html", "/oracle",
  "/oracle.html", "/contact", "/contact.html", "/admin", "/admin.html"
]);
const errors = [];
function checkReference(value, source) {
  if (!value || /^(?:#|data:|https?:|\/\/|mailto:|tel:|javascript:)/i.test(value)) return;
  const clean = value.split(/[?#]/, 1)[0];
  if (!clean || clean === "/" || clean.startsWith("/api/") || aliases.has(clean)) return;
  let target;
  if (clean.startsWith("/vendor/three/")) target = path.join(ROOT, "node_modules/three", clean.slice("/vendor/three/".length));
  else if (clean.startsWith("/")) target = path.join(ROOT, clean.slice(1));
  else target = path.resolve(path.dirname(source), clean);
  try {
    if (!statSync(target).isFile()) errors.push(`${path.relative(ROOT, source)} -> ${value} (not a file)`);
  } catch {
    errors.push(`${path.relative(ROOT, source)} -> ${value} (missing)`);
  }
}

for (const file of htmlFiles) {
  const source = readFileSync(file, "utf8");
  if (!/<html\b/i.test(source) || !/<\/html\s*>/i.test(source)) errors.push(`${path.relative(ROOT, file)} (missing html root element)`);
  for (const match of source.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) checkReference(match[1], file);
}

// Validate executable inline scripts embedded in HTML. Import maps and JSON script blocks are data, not JavaScript.
for (const file of htmlFiles) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const attributes = match[1];
    const code = match[2].trim();
    if (!code || /\bsrc\s*=/i.test(attributes) || /\btype\s*=\s*["'](?:importmap|application\/json|application\/ld\+json)["']/i.test(attributes)) continue;
    const result = spawnSync(process.execPath, ["--check", "--input-type=module"], { input: code, encoding: "utf8" });
    if (result.status !== 0) errors.push(path.relative(ROOT, file) + " (inline script syntax error): " + (result.stderr || result.stdout || "unknown syntax error").trim());
  }
}

for (const file of cssFiles) {
  const source = readFileSync(file, "utf8");
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "");
  let depth = 0;
  for (const char of stripped) {
    if (char === "{") depth += 1;
    if (char === "}") depth -= 1;
    if (depth < 0) break;
  }
  if (depth !== 0) errors.push(`${path.relative(ROOT, file)} (unbalanced CSS braces)`);
  for (const match of source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) checkReference(match[1].trim(), file);
}
const serverSourceForAssets = readFileSync(path.join(ROOT, "server.mjs"), "utf8");
const exactBlock = serverSourceForAssets.match(/const publicExact = new Set\(\[([\s\S]*?)\]\);/);
const publicExactPaths = new Set(exactBlock ? [...exactBlock[1].matchAll(/["']([^"']+)["']/g)].map(match => match[1]) : []);
for (const file of jsFiles) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/(?:from\s*|import\s*)["'](\/[^"']+)["']/g)) {
    const importedPath = match[1].split(/[?#]/, 1)[0];
    checkReference(importedPath, file);
    if (importedPath.startsWith("/lib/") && !publicExactPaths.has(importedPath.slice(1))) {
      errors.push(`${path.relative(ROOT, file)} -> ${importedPath} (not in static allowlist)`);
    }
  }
}
const apiRouterPath = path.join(ROOT, "api", "[...path].js");
const apiRouter = readFileSync(apiRouterPath, "utf8");
const importedHandlers = new Set();
for (const match of apiRouter.matchAll(/import\s+(\w+)\s+from\s+["']([^"']+)["']/g)) {
  importedHandlers.add(match[1]);
  const target = path.resolve(path.dirname(apiRouterPath), match[2]);
  try { if (!statSync(target).isFile()) errors.push(`API import ${match[1]} -> ${match[2]} (missing)`); }
  catch { errors.push(`API import ${match[1]} -> ${match[2]} (missing)`); }
}
for (const match of apiRouter.matchAll(/\["(\/api\/[^"]+)",\s*(\w+)\]/g)) {
  if (!importedHandlers.has(match[2])) errors.push(`API route ${match[1]} -> unimported handler ${match[2]}`);
}

// Ensure every literal frontend API endpoint maps to a registered handler.
const apiRoutes = new Set([...apiRouter.matchAll(/\["(\/api\/[^"]+)",\s*(\w+)\]/g)].map(match => match[1]));
for (const file of jsFiles) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/["'](\/api\/[A-Za-z0-9_/-]+)(?:[?#"'])/g)) {
    const apiPath = match[1].replace(/\/$/, "");
    if (apiPath !== "/api/oracle-live" && !apiRoutes.has(apiPath)) {
      errors.push(path.relative(ROOT, file) + " -> " + apiPath + " (no registered API route)");
    }
  }
}

const server = readFileSync(path.join(ROOT, "server.mjs"), "utf8");
for (const match of server.matchAll(/\["([^"]+)",\s*"([^"]+\.html)"\]/g)) {
  const destination = path.join(ROOT, match[2].replace(/^\//, ""));
  try { if (!statSync(destination).isFile()) errors.push(`route ${match[1]} -> ${match[2]} (missing)`); }
  catch { errors.push(`route ${match[1]} -> ${match[2]} (missing)`); }
}
if (errors.length) {
  process.stderr.write(errors.map(error => `Frontend asset check failed: ${error}`).join("\n") + "\n");
  process.exit(1);
}
console.log(`Frontend checks OK: ${htmlFiles.length} HTML pages, ${cssFiles.length} CSS files, ${jsFiles.length} JS modules and route targets checked.`);

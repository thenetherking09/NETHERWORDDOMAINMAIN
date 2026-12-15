import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const roots = ["api", "JS", "lib", "scripts", "test", "tests"];
const files = ["server.mjs", "server.ts"];

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(full);
  }
}

for (const root of roots) {
  try { walk(root); } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

const uniqueFiles = [...new Set(files)].sort();
let failed = false;
for (const file of uniqueFiles) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write(result.stderr || result.stdout || `Syntax check failed: ${file}\n`);
  }
}
if (failed) process.exit(1);
console.log(`JavaScript syntax OK: ${uniqueFiles.length} files checked.`);

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { VAULT_KEYS } from "../lib/realm-rules.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const galleryDir = path.join(__dirname, "../gallery");
fs.mkdirSync(galleryDir, { recursive: true });
const existingDirs = fs.existsSync(galleryDir)
  ? fs.readdirSync(galleryDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
  : [];

const vaults = [...new Set([...VAULT_KEYS, ...existingDirs])];

const archiveClips = {};
const archiveStats = {
  generatedAt: new Date().toISOString(),
  totals: {
    images: 0,
    clips: 0
  },
  vaults: {}
};

const IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|webp|gif|avif)$/i;
const CLIP_EXTENSIONS = /\.(mp4|webm|mov)$/i;

function numericStart(filename) {
  const match = String(filename).match(/^(\d+)/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

function countImages(vaultDir) {
  if (!fs.existsSync(vaultDir)) return 0;

  return fs.readdirSync(vaultDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && IMAGE_EXTENSIONS.test(entry.name))
    .length;
}

vaults.forEach(vault => {
  const vaultDir = path.join(galleryDir, vault);
  const clipsDir = path.join(vaultDir, "Clips");

  const images = countImages(vaultDir);
  let clips = [];

  if (fs.existsSync(clipsDir)) {
    clips = fs.readdirSync(clipsDir, { withFileTypes: true })
      .filter(entry => entry.isFile() && CLIP_EXTENSIONS.test(entry.name))
      .map(entry => entry.name)
      .sort((a, b) => numericStart(a) - numericStart(b));
  }

  archiveClips[vault] = clips;
  archiveStats.vaults[vault] = {
    images,
    clips: clips.length
  };

  archiveStats.totals.images += images;
  archiveStats.totals.clips += clips.length;
});

fs.writeFileSync(
  path.join(galleryDir, "clips.js"),
  `window.ArchiveClips = ${JSON.stringify(archiveClips, null, 2)};\n`
);
fs.writeFileSync(
  path.join(galleryDir, "archive-stats.json"),
  JSON.stringify(archiveStats, null, 2) + "\n"
);

console.log(`✓ Realm clips compiled: ${archiveStats.totals.clips} clips`);
console.log(`✓ Realm archive statistics compiled: ${archiveStats.totals.images} images across ${vaults.length} vaults`);

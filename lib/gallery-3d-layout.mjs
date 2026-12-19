import { GALLERY_VAULTS, normalizeVaultKey } from "./realm-rules.mjs";

export const GALLERY_3D_PAGE_SIZE = 12;

function parseClip(filename, vaultKey) {
  const name = String(filename || "");
  const match = name.match(/^(\d+)(?:\s*[-–]\s*(\d+))?/);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2] || match[1]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start) return null;
  return {
    filename: name,
    start,
    end,
    clipUrl: "/gallery/" + encodeURIComponent(vaultKey) + "/Clips/" + encodeURIComponent(name)
  };
}

export function buildGallery3DPage({
  vaultInput,
  totalImages = 0,
  page = 0,
  pageSize = GALLERY_3D_PAGE_SIZE,
  clipList = [],
  hallOfFame = []
} = {}) {
  const vaultKey = normalizeVaultKey(vaultInput) || GALLERY_VAULTS[0].key;
  const vaultMeta = GALLERY_VAULTS.find(vault => vault.key === vaultKey) || GALLERY_VAULTS[0];
  const imageCount = Math.max(0, Math.floor(Number(totalImages) || 0));
  const size = Math.max(1, Math.min(48, Math.floor(Number(pageSize) || GALLERY_3D_PAGE_SIZE)));
  const totalPages = Math.max(1, Math.ceil(imageCount / size));
  const safePage = Math.max(0, Math.min(totalPages - 1, Math.floor(Number(page) || 0)));
  const firstNumber = safePage * size + 1;
  const lastNumber = Math.min(imageCount, firstNumber + size - 1);
  const clips = (Array.isArray(clipList) ? clipList : [])
    .map(filename => parseClip(filename, vaultKey))
    .filter(Boolean);
  const clipsInSlice = clips.filter(clip => clip.end >= firstNumber && clip.start <= lastNumber);
  const selected = new Set((Array.isArray(hallOfFame) ? hallOfFame : [])
    .filter(item => normalizeVaultKey(item?.vault) === vaultKey)
    .map(item => Number(item.imageNumber)));
  const items = [];
  for (let number = firstNumber; number <= lastNumber; number += 1) {
    const clip = clipsInSlice.find(item => number >= item.start && number <= item.end);
    items.push({
      number,
      vault: vaultKey,
      isHallOfFame: selected.has(number),
      clipUrl: clip?.clipUrl || null
    });
  }
  return {
    vaultMeta,
    vaultKey,
    page: safePage,
    pageSize: size,
    totalPages,
    totalItems: imageCount,
    isEmpty: imageCount === 0,
    items,
    clipsInSlice
  };
}

export function computeExhibitionSlotTransform(index, count) {
  const safeCount = Math.max(1, Math.floor(Number(count) || 1));
  const safeIndex = Math.max(0, Math.min(safeCount - 1, Math.floor(Number(index) || 0)));
  const columns = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(safeCount))));
  const rows = Math.ceil(safeCount / columns);
  const row = Math.floor(safeIndex / columns);
  const column = safeIndex % columns;
  const rowItems = Math.min(columns, safeCount - row * columns);
  const x = (column - (rowItems - 1) / 2) * 4.2;
  const z = -1.5 - row * 5.2;
  const rotY = Math.atan2(-x, Math.max(1, -z));
  return { x, z, rotY };
}

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) {
    try {
      process.loadEnvFile(file);
    } catch {
      // Keep already-provided environment values; validation below is authoritative.
    }
  }
}

const APPLY = process.argv.includes("--apply");
const INCLUDE_CLIPS = process.argv.includes("--include-clips");
const REPOSITORY = process.env.LEGACY_MEDIA_REPOSITORY ?? "thenetherking09/NETHERWORLDDOMAINMAIN";
const REF = process.env.LEGACY_MEDIA_REF ?? "main";
const CORRIDOR_ID = "SECOND_GALLERY_OTM";
const BUCKET = "castle-media";
const PREFIX = "legacy/gallery/otm";
const MAX_ATTEMPTS = 5;
const CONCURRENCY = 4;

function log(message) {
  process.stdout.write(message + "\n");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, init = {}) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, init);
      if (response.ok) return response;
      if (![408, 429, 500, 502, 503, 504].includes(response.status)) {
        throw new Error(`HTTP ${response.status} for ${url}`);
      }
      lastError = new Error(`HTTP ${response.status} for ${url}`);
      const retryAfter = Number(response.headers.get("retry-after") ?? 0);
      await sleep(Math.max(retryAfter * 1000, attempt * 900));
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) await sleep(attempt * 900);
    }
  }
  throw lastError ?? new Error("Request failed after retries.");
}

async function mapLimit(items, limit, worker) {
  let cursor = 0;
  const results = new Array(items.length);
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

async function readAllRows(client, table, columns, configure = (query) => query) {
  const rows = [];
  const pageSize = 1000;
  for (let start = 0; ; start += pageSize) {
    let query = client.from(table).select(columns).range(start, start + pageSize - 1);
    query = configure(query);
    const { data, error } = await query;
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}

function safeStorageName(sourcePath) {
  const relativePath = sourcePath.replace(/^gallery\/otm\//i, "");
  const safePath = relativePath
    .split("/")
    .map((part) => part.replace(/[^a-zA-Z0-9._-]/g, "_"))
    .join("/");
  return `${PREFIX}/${safePath}`;
}

async function main() {
  const treeUrl = `https://api.github.com/repos/${REPOSITORY}/git/trees/${encodeURIComponent(REF)}?recursive=1`;
  const githubHeaders = {
    accept: "application/vnd.github+json",
    "user-agent": "netherworld-castle-media-archive",
  };
  if (process.env.GITHUB_TOKEN) githubHeaders.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const treeResponse = await fetchWithRetry(treeUrl, { headers: githubHeaders });
  const tree = await treeResponse.json();
  if (!Array.isArray(tree.tree)) throw new Error("GitHub did not return a repository tree.");

  const legacyRootPattern = /^gallery\/otm\//i;
  const imageEntries = tree.tree
    .filter((entry) => entry.type === "blob" && legacyRootPattern.test(entry.path) && /\.(?:jpe?g|png|webp|gif)$/i.test(entry.path))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const clipEntries = tree.tree.filter(
    (entry) => entry.type === "blob" && legacyRootPattern.test(entry.path) && /\.(?:mp4|webm)$/i.test(entry.path),
  );
  const importEntries = INCLUDE_CLIPS
    ? [...imageEntries, ...clipEntries].sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }))
    : imageEntries;
  const totalBytes = importEntries.reduce((sum, entry) => sum + (entry.size ?? 0), 0);

  log(`Legacy repository: ${REPOSITORY}@${REF}`);
  log(`OTM image archive: ${imageEntries.length} files (JPEG, PNG, WebP, GIF)`);
  log(`Legacy video entries: ${clipEntries.length} (MP4/WebM; use --include-clips after git lfs pull)`);
  log(`Selected for import: ${importEntries.length} entries · Git tree size estimate ${(totalBytes / 1024 / 1024).toFixed(2)} MiB`);
  log("Imported images will be PRIVATE media assets and ARCHIVED exhibits; nothing is published automatically.");

  if (!APPLY) {
    log("DRY RUN ONLY. Review the counts, then rerun with --apply to upload.");
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !secretKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and server-only SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).");
  }

  const supabase = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: bucket, error: bucketError } = await supabase.storage.getBucket(BUCKET);
  if (bucketError || !bucket) {
    throw new Error(`The private ${BUCKET} bucket is unavailable. Run the consolidated castle SQL first.`);
  }

  const existingAssets = await readAllRows(
    supabase,
    "media_assets",
    "id, storage_path, metadata",
    (query) => query.eq("storage_bucket", BUCKET),
  );
  const assetBySource = new Map(
    existingAssets
      .filter((asset) => typeof asset.metadata?.source_path === "string")
      .map((asset) => [asset.metadata.source_path, asset]),
  );
  const assetByStoragePath = new Map(existingAssets.map((asset) => [asset.storage_path, asset]));
  const existingItems = await readAllRows(
    supabase,
    "gallery_items",
    "id, media_asset_id",
    (query) => query.eq("corridor_id", CORRIDOR_ID),
  );
  const itemAssetIds = new Set(existingItems.map((item) => item.media_asset_id));

  let imported = 0;
  let alreadyPresent = 0;
  let failed = 0;

  await mapLimit(importEntries, CONCURRENCY, async (entry, index) => {
    try {
      const storagePath = safeStorageName(entry.path);
      let asset = assetBySource.get(entry.path) ?? assetByStoragePath.get(storagePath);
      if (!asset) {
        let bytes;
        const isVideo = /\.(?:mp4|webm)$/i.test(entry.path);
        if (isVideo) {
          if (!existsSync(entry.path)) {
            throw new Error("Local video bytes are missing. Clone the repository and run git lfs pull first.");
          }
          bytes = new Uint8Array(await readFile(entry.path));
        } else {
          const encodedPath = entry.path.split("/").map(encodeURIComponent).join("/");
          const rawUrl = `https://raw.githubusercontent.com/${REPOSITORY}/${encodeURIComponent(REF)}/${encodedPath}`;
          const response = await fetchWithRetry(rawUrl, { headers: { "user-agent": "netherworld-castle-media-archive" } });
          bytes = new Uint8Array(await response.arrayBuffer());
        }

        const pointerText = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 200)));
        if (pointerText.startsWith("version https://git-lfs.github.com/spec/v1")) {
          throw new Error("Git LFS pointer encountered instead of media bytes. Run git lfs pull.");
        }
        if (bytes.byteLength < 4 || bytes.byteLength > 50 * 1024 * 1024) {
          throw new Error(`Unexpected media size: ${bytes.byteLength} bytes.`);
        }

        const extension = entry.path.split(".").pop()?.toLowerCase() ?? "";
        const contentTypeByExtension = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", webm: "video/webm" };
        const contentType = contentTypeByExtension[extension];
        if (!contentType) throw new Error(`Unsupported media extension: .${extension}`);
        const mediaType = isVideo ? "VIDEO" : "IMAGE";
        const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, bytes, {
          contentType,
          cacheControl: "31536000",
          upsert: true,
        });
        if (uploadError) throw new Error(`Storage upload failed: ${uploadError.message}`);

        const { data: insertedAsset, error: insertError } = await supabase
          .from("media_assets")
          .insert({
            owner_id: null,
            storage_bucket: BUCKET,
            storage_path: storagePath,
            media_type: mediaType,
            title: `Legacy OTM Archive ${String(index + 1).padStart(4, "0")}`,
            visibility_state: "PRIVATE",
            processing_state: "READY",
            metadata: {
              source_repository: REPOSITORY,
              source_ref: REF,
              source_path: entry.path,
              source_sha: entry.sha,
              size_bytes: bytes.byteLength,
              archive_state: "LEGACY_UNREVIEWED",
            },
          })
          .select("id, storage_path, metadata")
          .single();

        if (insertError || !insertedAsset) {
          await supabase.storage.from(BUCKET).remove([storagePath]);
          throw new Error(`Media record insert failed: ${insertError?.message ?? "No row returned"}`);
        }
        asset = insertedAsset;
        assetBySource.set(entry.path, asset);
        assetByStoragePath.set(storagePath, asset);
      }

      if (!itemAssetIds.has(asset.id)) {
        const { error: itemError } = await supabase.from("gallery_items").insert({
          corridor_id: CORRIDOR_ID,
          media_asset_id: asset.id,
          title: asset.metadata?.archive_state
            ? `Legacy OTM Archive ${String(index + 1).padStart(4, "0")}`
            : `Legacy OTM Exhibit ${String(index + 1).padStart(4, "0")}`,
          description: "Imported from the preserved media-only repository. Review and curate before publication.",
          visibility_state: "ARCHIVED",
          display_order: index + 1,
          created_by: null,
        });
        if (itemError) throw new Error(`Archived exhibit insert failed: ${itemError.message}`);
        itemAssetIds.add(asset.id);
      } else {
        alreadyPresent += 1;
      }

      imported += 1;
      if ((index + 1) % 25 === 0 || index + 1 === importEntries.length) {
        log(`Processed ${index + 1}/${importEntries.length} · imported/verified ${imported} · existing ${alreadyPresent} · failed ${failed}`);
      }
    } catch (error) {
      failed += 1;
      log(`FAILED ${entry.path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  log(`Finished. Imported/verified: ${imported}; already present: ${alreadyPresent}; failed: ${failed}.`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  log(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

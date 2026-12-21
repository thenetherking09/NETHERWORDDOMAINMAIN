#!/usr/bin/env python3
"""Download a CC0 model from Poly Haven and preserve its source metadata.

Usage:
  python scripts/assets/acquire_polyhaven_asset.py modular_fort_01 --resolution 1k

The script downloads the original Poly Haven package; it does not silently
convert or claim to integrate the asset into the production renderer.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import urllib.request
from pathlib import Path
from urllib.parse import unquote, urlparse

BASE = "https://api.polyhaven.com"
UA = "NetherworldCastle/1.0 (https://github.com/thenetherking09/NETHERWORLDDOMAINMAIN; open asset acquisition)"


def fetch_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.loads(response.read())


def find_gltf_entries(node, resolution, path=()):
    found = []
    if isinstance(node, dict):
        for key, value in node.items():
            next_path = path + (str(key).lower(),)
            if str(key).lower() in {"gltf", "glb"} and isinstance(value, dict) and "url" in value:
                if resolution.lower() in next_path:
                    found.append((str(key).lower(), value))
            else:
                found.extend(find_gltf_entries(value, resolution, next_path))
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found.extend(find_gltf_entries(value, resolution, path + (str(index),)))
    return found


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("asset_id")
    parser.add_argument("--resolution", default="1k")
    parser.add_argument("--output-dir", default="acquired-assets")
    args = parser.parse_args()

    if not re.fullmatch(r"[a-zA-Z0-9_-]+", args.asset_id):
        raise SystemExit("Invalid Poly Haven asset ID")
    info = fetch_json(f"{BASE}/info/{args.asset_id}")
    files = fetch_json(f"{BASE}/files/{args.asset_id}")
    entries = find_gltf_entries(files, args.resolution)
    if not entries:
        raise SystemExit(f"No glTF/GLB download entry found for {args.asset_id}; inspect the API response before proceeding.")

    # Prefer GLB when the source provides it; otherwise preserve the GLTF package.
    entries.sort(key=lambda item: item[0] != "glb")
    fmt, entry = entries[0]
    url = entry["url"]
    output = Path(args.output_dir) / args.asset_id
    output.mkdir(parents=True, exist_ok=True)
    filename = Path(unquote(urlparse(url).path)).name or f"{args.asset_id}.{fmt}"
    destination = output / filename
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=180) as response, destination.open("wb") as target:
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            target.write(chunk)

    digest = hashlib.md5(destination.read_bytes()).hexdigest()
    expected = entry.get("md5")
    if expected and digest.lower() != expected.lower():
        destination.unlink(missing_ok=True)
        raise SystemExit(f"MD5 mismatch for {filename}: expected {expected}, got {digest}")

    metadata = {
        "asset_id": args.asset_id,
        "name": info.get("name", args.asset_id),
        "authors": info.get("authors", []),
        "source": f"https://polyhaven.com/a/{args.asset_id}",
        "license": "CC0",
        "license_url": "https://polyhaven.com/license",
        "resolution": args.resolution,
        "format": fmt,
        "download_url": url,
        "md5": digest,
        "file": filename,
        "note": "Original source package. Inspect geometry, materials, dependencies and scale before production integration.",
    }
    (output / "ASSET-METADATA.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    (output / "LICENSE.txt").write_text(
        "Poly Haven assets are licensed CC0. Source: https://polyhaven.com/license\n"
        "Asset page: " + metadata["source"] + "\n",
        encoding="utf-8",
    )
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    main()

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
from urllib.parse import unquote, urlparse, urljoin

BASE = "https://api.polyhaven.com"
UA = "NetherworldCastle/1.0 (https://github.com/thenetherking09/NETHERWORLDDOMAINMAIN; open asset acquisition)"


def fetch_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.loads(response.read())


def find_gltf_package_entries(node, resolution, path=()):
    """Collect every downloadable file belonging to the requested glTF resolution."""
    found = []
    if isinstance(node, dict):
        for key, value in node.items():
            next_path = path + (str(key).lower(),)
            if isinstance(value, dict) and "url" in value:
                joined = "/".join(next_path)
                if resolution.lower() in next_path and "gltf" in joined:
                    found.append((next_path, value))
            else:
                found.extend(find_gltf_package_entries(value, resolution, next_path))
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found.extend(find_gltf_package_entries(value, resolution, path + (str(index),)))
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
    entries = find_gltf_package_entries(files, args.resolution)
    if not entries:
        raise SystemExit(f"No glTF package entries found for {args.asset_id} at {args.resolution}.")

    # Prefer a self-contained GLB. For glTF, download every dependency exposed
    # by the API so buffers and textures are not silently omitted.
    entries.sort(key=lambda item: ("glb" not in "/".join(item[0]), len(item[0])))
    output = Path(args.output_dir) / args.asset_id
    output.mkdir(parents=True, exist_ok=True)
    downloaded = []
    primary = None
    for entry_path, entry in entries:
        url = entry["url"]
        filename = Path(unquote(urlparse(url).path)).name
        if not filename:
            raise SystemExit(f"Download URL has no filename: {url}")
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
        downloaded.append({"file": filename, "md5": digest, "url": url})
        if filename.lower().endswith((".glb", ".gltf")) and primary is None:
            primary = filename

    if primary is None:
        raise SystemExit("The requested glTF package did not contain a .gltf or .glb scene file.")

    # Fetch external glTF buffers and texture images referenced by URI.
    primary_entry = next(item for item in downloaded if item["file"] == primary)
    scene_path = output / primary
    if primary.lower().endswith(".gltf"):
        scene = json.loads(scene_path.read_text(encoding="utf-8"))
        dependencies = [
            resource["uri"]
            for resource in list(scene.get("buffers", [])) + list(scene.get("images", []))
            if resource.get("uri") and not resource["uri"].startswith(("data:", "blob:"))
        ]
        for relative_uri in dependencies:
            dependency_url = urljoin(primary_entry["url"], relative_uri)
            relative_path = unquote(urlparse(dependency_url).path.split("/" + args.asset_id + "/", 1)[-1])
            if relative_path.startswith("/") or ".." in Path(relative_path).parts:
                raise SystemExit(f"Unsafe glTF dependency path: {relative_uri}")
            dependency_path = output / relative_path
            dependency_path.parent.mkdir(parents=True, exist_ok=True)
            request = urllib.request.Request(dependency_url, headers={"User-Agent": UA})
            with urllib.request.urlopen(request, timeout=180) as response, dependency_path.open("wb") as target:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    target.write(chunk)
            downloaded.append({
                "file": str(dependency_path.relative_to(output)),
                "md5": hashlib.md5(dependency_path.read_bytes()).hexdigest(),
                "url": dependency_url,
            })

    metadata = {
        "asset_id": args.asset_id,
        "name": info.get("name", args.asset_id),
        "authors": info.get("authors", []),
        "source": f"https://polyhaven.com/a/{args.asset_id}",
        "license": "CC0",
        "license_url": "https://polyhaven.com/license",
        "resolution": args.resolution,
        "format": Path(primary).suffix.lstrip("."),
        "file": primary,
        "downloaded_files": downloaded,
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

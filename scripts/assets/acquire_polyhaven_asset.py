#!/usr/bin/env python3
"""Acquire a complete Poly Haven glTF package, including API-declared dependencies."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import urllib.request
from pathlib import Path
from urllib.parse import unquote, urlparse

BASE = "https://api.polyhaven.com"
UA = "NetherworldCastle/1.1 (https://github.com/thenetherking09/NETHERWORLDDOMAINMAIN; castle environment asset pipeline)"


def fetch_json(url: str):
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read())


def find_gltf_package(files: dict, resolution: str):
    """Find the glTF package record and its explicit API include dependencies."""
    matches = []

    def walk(node, path=()):
        if isinstance(node, dict):
            if "url" in node and "gltf" in "/".join(path).lower() and resolution.lower() in path:
                matches.append((path, node))
                return
            for key, value in node.items():
                walk(value, path + (str(key).lower(),))

    walk(files)
    if not matches:
        raise SystemExit(f"No glTF package found at {resolution}.")
    matches.sort(key=lambda item: len(item[0]))
    return matches[0]


def download(url: str, destination: Path, expected_md5: str | None):
    destination.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=240) as response, destination.open("wb") as target:
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            target.write(chunk)
    digest = hashlib.md5(destination.read_bytes()).hexdigest()
    if expected_md5 and digest.lower() != expected_md5.lower():
        destination.unlink(missing_ok=True)
        raise SystemExit(f"MD5 mismatch for {destination.name}: expected {expected_md5}, got {digest}")
    return digest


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
    package_path, package = find_gltf_package(files, args.resolution)
    output = Path(args.output_dir) / args.asset_id
    output.mkdir(parents=True, exist_ok=True)

    main_url = package["url"]
    main_name = Path(unquote(urlparse(main_url).path)).name
    if not main_name.lower().endswith((".gltf", ".glb")):
        raise SystemExit(f"Expected glTF/GLB package, got {main_name}")
    downloaded = [{
        "file": main_name,
        "md5": download(main_url, output / main_name, package.get("md5")),
        "url": main_url,
    }]

    # Poly Haven's documented fileWithIncludes.include map contains exact
    # dependency paths and URLs. Do not guess CDN paths from glTF URIs.
    include = package.get("include") or {}
    if not isinstance(include, dict):
        raise SystemExit("Unexpected Poly Haven include structure; refusing an incomplete package.")
    for relative_name, dependency in include.items():
        if not isinstance(dependency, dict) or not dependency.get("url"):
            raise SystemExit(f"Invalid dependency entry: {relative_name}")
        relative_path = Path(str(relative_name))
        if relative_path.is_absolute() or ".." in relative_path.parts:
            raise SystemExit(f"Unsafe dependency path: {relative_name}")
        digest = download(dependency["url"], output / relative_path, dependency.get("md5"))
        downloaded.append({
            "file": relative_path.as_posix(),
            "md5": digest,
            "url": dependency["url"],
        })

    # Validate every external URI in the glTF resolves to a downloaded file.
    if main_name.lower().endswith(".gltf"):
        scene = json.loads((output / main_name).read_text(encoding="utf-8"))
        present = {item["file"] for item in downloaded}
        missing = []
        for resource in list(scene.get("buffers", [])) + list(scene.get("images", [])):
            uri = resource.get("uri")
            if not uri or uri.startswith(("data:", "blob:")):
                continue
            decoded = unquote(uri)
            if decoded not in present and Path(decoded).name not in {Path(p).name for p in present}:
                missing.append(uri)
        if missing:
            raise SystemExit("Poly Haven include list did not satisfy glTF dependencies: " + ", ".join(missing))

    metadata = {
        "asset_id": args.asset_id,
        "name": info.get("name", args.asset_id),
        "authors": info.get("authors", []),
        "source": f"https://polyhaven.com/a/{args.asset_id}",
        "license": "CC0",
        "license_url": "https://polyhaven.com/license",
        "resolution": args.resolution,
        "format": Path(main_name).suffix.lstrip("."),
        "file": main_name,
        "downloaded_files": downloaded,
        "note": "Complete original source package; inspect geometry, materials and scale before production integration.",
    }
    (output / "ASSET-METADATA.json").write_text(json.dumps(metadata, indent=2) + "\\n", encoding="utf-8")
    (output / "LICENSE.txt").write_text(
        "Poly Haven assets are licensed CC0. Source: https://polyhaven.com/license\\n"
        "Asset page: " + metadata["source"] + "\\n",
        encoding="utf-8",
    )
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    main()

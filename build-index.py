import hashlib
import json
import os
import re
import zipfile

GITHUB_USER = "zzz4"
REPO_NAME = "valenced-plugins"
REPO_TITLE = "zeno's Plugins"
REPO_DESC = "Custom plugins for Valenced."
POOL_DIR = "pool"
OUTPUT_FILE = "index.json"

BASE_URL = f"https://{GITHUB_USER}.github.io/{REPO_NAME}/{POOL_DIR}"


def parse_version(v: str):
    return [int(x) if x.isdigit() else x for x in re.split(r"[.-]", v)]


def main():
    plugins_map = {}

    if not os.path.isdir(POOL_DIR):
        os.makedirs(POOL_DIR)

    for filename in sorted(os.listdir(POOL_DIR)):
        if not filename.endswith(".zip"):
            continue

        filepath = os.path.join(POOL_DIR, filename)
        with open(filepath, "rb") as f:
            raw = f.read()
            sha256 = hashlib.sha256(raw).hexdigest().lower()
            size = len(raw)

        with zipfile.ZipFile(filepath, "r") as zf:
            if "manifest.json" not in zf.namelist():
                print(f"[SKIP] {filename}: manifest.json manquant")
                continue
            manifest = json.loads(zf.read("manifest.json").decode("utf-8-sig"))

        pid = manifest["id"]
        version = manifest["version"]

        if pid not in plugins_map:
            plugins_map[pid] = {
                "name": manifest["name"],
                "description": manifest.get("description", ""),
                "author": manifest.get("author", "zeno"),
                "channels": {"latest": version},
                "versions": {},
            }

        plugins_map[pid]["versions"][version] = {
            "url": f"{BASE_URL}/{filename}",
            "sha256": sha256,
            "size": size,
            "dependencies": manifest.get(
                "dependencies",
                {"valenced.api": {"version": ">=1 <2"}, "discord": {"version": "*"}},
            ),
        }

        # Met à jour le canal latest avec la version la plus récente
        all_versions = sorted(plugins_map[pid]["versions"].keys(), key=parse_version)
        latest = all_versions[-1]
        plugins_map[pid]["channels"]["latest"] = latest

        # Met à jour les métadonnées depuis la dernière version
        if latest == version:
            plugins_map[pid]["name"] = manifest["name"]
            plugins_map[pid]["description"] = manifest.get("description", "")
            plugins_map[pid]["author"] = manifest.get("author", "zeno")

    index_data = {
        "format": 1,
        "name": REPO_TITLE,
        "description": REPO_DESC,
        "plugins": plugins_map,
    }

    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(index_data, f, indent=2, ensure_ascii=False)

    print(f"OK -> {OUTPUT_FILE} généré avec {len(plugins_map)} plugin(s).")


if __name__ == "__main__":
    main()
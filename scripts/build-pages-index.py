#!/usr/bin/env python3
"""重建 app/data/pages/index.json。

页面 JSON 以 TitleID 命名，本身不含标题；跨区匹配（港/欧/美版本 TitleID 不同）
需要一份 TitleID -> (标题, 平台) 的索引。标题优先取 ps5-manager 的离线元数据
config/overdrive_games/*.json，缺失时回退到 NASdrive 旧 catalog。

用法（在仓库根目录）：
    python3 scripts/build-pages-index.py            # 自动找 ../ps5-manager
    python3 scripts/build-pages-index.py --meta-dir /path/to/ps5-manager/config/overdrive_games
    python3 scripts/build-pages-index.py --catalog  # 从 git HEAD 的旧 catalog 补缺失标题
"""

import argparse
import glob
import json
import os
import re
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = os.path.join(ROOT, "app", "data", "pages")


def page_ids():
    return sorted(
        os.path.basename(path)[:-5]
        for path in glob.glob(os.path.join(PAGES, "*.json"))
        if os.path.basename(path) != "index.json"
    )


def from_meta_dir(directory):
    out = {}
    for path in glob.glob(os.path.join(directory, "*.json")):
        try:
            with open(path, encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            continue
        title_id = (data.get("id") or os.path.basename(path)[:-5]).upper()
        title = (data.get("title") or "").strip()
        platform = (data.get("platform") or "").strip().lower()
        if platform not in ("", "ps5", "ps4"):
            platform = ""
        if title_id:
            out[title_id] = (title, platform)
    return out


def from_catalog():
    """旧 catalog.js 里只有部分页面有记录；解析不到就跳过。"""
    try:
        text = subprocess.check_output(
            ["git", "-C", ROOT, "show", "HEAD:app/data/catalog.js"],
            text=True,
            errors="replace",
        )
    except (OSError, subprocess.CalledProcessError):
        return {}
    pattern = re.compile(
        r'\{\s*"id":\s*"([A-Z0-9]{9})",\s*"title":\s*"((?:[^"\\]|\\.)*)",\s*"platform":\s*"(ps5|ps4)"'
    )
    out = {}
    for match in pattern.finditer(text):
        title_id, raw_title, platform = match.group(1), match.group(2), match.group(3)
        try:
            out[title_id] = (json.loads(f'"{raw_title}"'), platform)
        except ValueError:
            continue
    return out


def platform_for(title_id, platform):
    if platform in ("ps5", "ps4"):
        return platform
    return "ps5" if title_id.startswith("PPSA") else "ps4"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--meta-dir", default=os.path.join(ROOT, "..", "ps5-manager", "config", "overdrive_games"))
    parser.add_argument("--catalog", action="store_true", help="缺失标题时从 git HEAD 的旧 catalog 补齐")
    args = parser.parse_args()

    titles = from_meta_dir(args.meta_dir) if os.path.isdir(args.meta_dir) else {}
    if args.catalog or not titles:
        for title_id, value in from_catalog().items():
            titles.setdefault(title_id, value)

    entries = []
    missing = []
    for title_id in page_ids():
        title, platform = titles.get(title_id, ("", ""))
        if not title:
            missing.append(title_id)
        entries.append({"id": title_id, "title": title, "platform": platform_for(title_id, platform)})

    payload = {
        "source": "ps5-manager/config/overdrive_games + overdrive catalog",
        "count": len(entries),
        "pages": entries,
    }
    target = os.path.join(PAGES, "index.json")
    with open(target, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
        handle.write("\n")

    print(f"{target}: {len(entries)} pages, {os.path.getsize(target) / 1024:.0f} KiB")
    if missing:
        print(f"{len(missing)} pages have no title (TitleID matching only): {', '.join(missing)}")


if __name__ == "__main__":
    main()

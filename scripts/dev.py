#!/usr/bin/env python3
"""改一处看一处：只重新打包 JS，不重跑 cmake，保存后 2 秒内窗口就刷新。

`npm run dev`（= cli.py preview --watch）每次保存都会重跑一遍 cmake configure + build，
实测 18 秒；而预览进程是 `ps5-react-preview <bundle.js>`，JS 改了根本不用重编二进制。
这个脚本把两种情况分开：

- 只改 `app/` 下的文件 → 重新 bundle（约 1.3s）+ 重启进程
- 改了 `ps5-react/native` 或 `runtime` → 老老实实完整构建一次

用法（在仓库根目录）：
    npm run dev                     # 日常用这个
    python3 scripts/dev.py --keep   # 退出时留着窗口

重启后会把焦点放回改动前的那个元素（同一页面上），方便接着改。
控制通道在 /tmp/ps5-drive.sock，可以同时用 ps5_drive.py 的 snapshot / shot 调试。
"""

import argparse
import fcntl
import json
import os
import re
import socket
import subprocess
import sys
import time
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REACT = ROOT / "ps5-react"
sys.path.insert(0, str(REACT / "tools"))

# 与 npm run preview 一致：GCC 会在 archive_preflight.cpp 的越界警告上停下来。
os.environ.setdefault("CC", "clang")
os.environ.setdefault("CXX", "clang++")

from cli import desktop, preview_env, preview_layout, stop_preview  # noqa: E402
from common import (app_config, app_files, bundle, dependency,  # noqa: E402
                    layout_directory)

SOCKET = "/tmp/ps5-drive.sock"
BINARY = REACT / ".build" / "app" / "desktop" / "ps5-react-preview"
# 控制通道的 snapshot 与 click 都用渲染像素，两边单位一致，不需要换算。


def stamp(paths):
    entries = []
    for path in paths:
        if path.name.startswith("."):
            continue
        try:
            stat = path.stat()
        except FileNotFoundError:
            continue  # 编辑器保存时会先改名再写，中间可能短暂不存在
        entries.append((str(path), stat.st_mtime_ns, stat.st_size))
    return tuple(entries)


def app_paths(app):
    return list(app_files(app))


def host_paths():
    """改了这些才需要重编二进制。"""
    return [path
            for folder in ("runtime", "native")
            for path in sorted((REACT / folder).rglob("*"))
            if path.is_file()]


def binary_fresh():
    if not BINARY.exists():
        return False
    newest = max((path.stat().st_mtime for path in host_paths()), default=0)
    return BINARY.stat().st_mtime >= newest


def control(line, timeout=5):
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
        client.settimeout(timeout)
        client.connect(SOCKET)
        client.sendall((line + "\n").encode())
        chunks = []
        while chunk := client.recv(65536):
            chunks.append(chunk)
    return b"".join(chunks).decode(errors="replace").strip()


def wait_ready(timeout=90):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            control("snapshot", timeout=1)
            return True
        except OSError:
            time.sleep(0.1)
    return False


def launch(command, directory, app):
    if SOCKET and Path(SOCKET).exists():
        Path(SOCKET).unlink()  # 上一个进程留下的 socket 文件会让 bind 失败
    env = {**preview_env(app), "PS5_REACT_CONTROL": SOCKET}
    return subprocess.Popen([str(part) for part in command], cwd=directory, env=env)


def build_full(app):
    """完整构建：cmake configure + build + 打包。只在 native/runtime 变了才用。"""
    with open(REACT / ".build/build.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        return desktop(app)


@lru_cache(maxsize=1)
def embedded_react():
    """依赖校验一次要 13 秒，而打包只要 1 秒——所以整个进程只校验一遍。"""
    return dependency("embeddedReact")


def command_for(app):
    """不重编二进制，只把 JS 重新打一遍，返回启动命令。"""
    _, config, generated = bundle(app, embedded_react())
    directory = layout_directory(generated, preview_layout(config))
    return [BINARY, directory / "app.bundle.js"], directory


def snapshot():
    """控制通道的 snapshot 是 JSON：每项含 focusKey / x / y / width / height / focused。"""
    try:
        return json.loads(control("snapshot", timeout=3))
    except (OSError, json.JSONDecodeError):
        return []


def on_screen():
    return [node for node in snapshot()
            if node.get("visible") and not node.get("inert")]


def remember_state():
    """重启前记下停在哪：详情页记 TitleID，其它页面记焦点 key。"""
    nodes = on_screen()
    for node in nodes:
        found = re.match(r"(?:download|favorite):([A-Z]{4}\d{5})", node.get("focusKey") or "")
        if found:
            return ("detail", found.group(1))
    for node in nodes:
        if node.get("focused") and node.get("focusKey"):
            return ("focus", node["focusKey"])
    return None


def tap(node):
    """点一个元素的中心。"""
    x = round(node["x"] + node["width"] / 2)
    y = round(node["y"] + node["height"] / 2)
    return control(f"click {x} {y}", timeout=3) == "ok"


def restore_state(state):
    """重启后窗口首帧就有了，但清单要几秒——所以这里轮询等元素出现。"""
    if not state:
        return False
    kind, value = state
    # 「最近浏览」一定包含刚看的那款，比随机的「You might like」靠谱。
    wanted = (f"recent:{value}", f"popular:{value}", f"card:{value}") if kind == "detail" else (value,)
    deadline = time.time() + 5
    while time.time() < deadline:
        try:
            matches = [node for node in on_screen() if node.get("focusKey") in wanted]
        except OSError:
            matches = []
        for node in matches:
            key = node["focusKey"]
            if kind != "detail":
                return control(f"focus {value}", timeout=3) == "ok"
            # 详情页：先聚焦把它滚进视口，再按新坐标点开（最近浏览常在页面底部）。
            try:
                if control(f"focus {key}", timeout=3) != "ok":
                    continue
                for fresh in on_screen():
                    if fresh.get("focusKey") == key and tap(fresh):
                        return True
            except OSError:
                continue
        time.sleep(0.4)
    return False


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--app-dir", default=str(ROOT / "app"))
    parser.add_argument("--keep", action="store_true", help="Ctrl+C 退出时留着窗口")
    args = parser.parse_args()
    app = Path(args.app_dir).resolve()
    app_config(app)  # 早失败：app.json 有问题就别往下走了

    if binary_fresh():
        command, directory = command_for(app)
    else:
        print("首次需要完整构建（cmake，约 20 秒）…", flush=True)
        command, directory = build_full(app)

    process = launch(command, directory, app)
    if not wait_ready():
        raise SystemExit("预览没起来，看 ps5-react/.build/app/desktop 下的日志")
    print("在跑了。改 app/ 下的文件，保存即刷新；Ctrl+C 停止。", flush=True)

    app_stamp, host_stamp = stamp(app_paths(app)), stamp(host_paths())
    try:
        while True:
            if process is not None and process.poll() is not None:
                if process.returncode == 0:
                    return
                print("预览退出了。改一下代码再保存就会重试。", flush=True)
                process = None
            time.sleep(0.25)
            new_app, new_host = stamp(app_paths(app)), stamp(host_paths())
            if (new_app, new_host) == (app_stamp, host_stamp):
                continue
            time.sleep(0.2)  # 等编辑器把保存/改名做完
            new_app, new_host = stamp(app_paths(app)), stamp(host_paths())

            state = remember_state()
            stop_preview(process)
            process = None
            started = time.time()
            try:
                if new_host != host_stamp:
                    print("改了 native/runtime，完整重建…", flush=True)
                    command, directory = build_full(app)
                else:
                    command, directory = command_for(app)
                process = launch(command, directory, app)
                wait_ready()
                restore_state(state)
                print(f"已刷新（{time.time() - started:.1f}s）", flush=True)
            except (ValueError, RuntimeError, subprocess.CalledProcessError) as error:
                print(f"构建失败：{error}\n改好再保存即可。", flush=True)
            app_stamp, host_stamp = new_app, new_host
    except KeyboardInterrupt:
        pass
    finally:
        if not args.keep:
            stop_preview(process)


if __name__ == "__main__":
    main()

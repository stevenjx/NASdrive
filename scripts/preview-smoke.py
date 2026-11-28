#!/usr/bin/env python3
"""本机冒烟：启动桌面预览，把主要页面截成图，顺手报出日志里的异常。

桌面预览跑的是同一份 JS，所以改完 app/ 下的代码先跑这个，确认没问题再上机。
唯一测不了的是真正的安装：桌面端 `Packages.install` 固定失败，最后一步仍需真机。

用法（在仓库根目录）：
    python3 scripts/preview-smoke.py                        # 用上次记住的 NAS 地址
    python3 scripts/preview-smoke.py --host 10.10.10.252    # 顺便把地址记下来
    python3 scripts/preview-smoke.py --out /tmp/shots       # 换输出目录
    python3 scripts/preview-smoke.py --keep                 # 截完不关窗口，接着手动点

截图落在 ps5-react/.build/preview-shots/，每张 1920×1080。
已经开着的预览会被关掉——控制通道同一时间只能有一个。
"""

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REACT = ROOT / "ps5-react"
DRIVE = REACT / "tools" / "ps5_drive.py"
SETTINGS = REACT / ".build/app/sandbox/download0/nasdrive/settings.json"
DEFAULT_OUT = REACT / ".build/preview-shots"

# 顶栏入口：key -> 截图名。首页是启动默认页，不点。
TABS = [
    ("nav:downloads", "04-installs"),
    ("nav:nas", "05-server"),
    ("nav:files", "06-files"),
]

# 卡片 key 是 popular:PPSA03016 / recent:PPSA03016 / card:CUSA12345；
# popular:all 是「See all」标题，不算。
CARD_KEY = re.compile(r"^(?:card|popular|recent):[A-Z]{4}\d{5}$")

# snapshot 的一行：@e13  "AAVG ..." key=popular:PPSA03016 [32,242 152x299]
ELEMENT = re.compile(r'key=(\S+)\s+\[(-?\d+),(-?\d+) (\d+)x(\d+)\]')

NOISE = ("[PS5-REACT] frame:", "[PS5-REACT] images:", "[PS5-REACT] slow frame:", "[pad]")


def preview_env():
    """预览构建要用的环境：clang + macOS 上 sdl2-compat 的 cmake 配置目录。"""
    env = dict(os.environ)
    env.setdefault("CC", "clang")
    env.setdefault("CXX", "clang++")
    if sys.platform == "darwin" and not env.get("CMAKE_PREFIX_PATH"):
        for prefix in ("/opt/homebrew/opt/sdl2-compat", "/usr/local/opt/sdl2-compat"):
            if Path(prefix, "lib/cmake/SDL2/SDL2Config.cmake").exists():
                env["CMAKE_PREFIX_PATH"] = prefix
                break
    return env


def drive(*args, check=True):
    """调 ps5-react 的控制通道脚本，返回它打印的那一行。"""
    result = subprocess.run([sys.executable, str(DRIVE), *args], cwd=REACT,
                            capture_output=True, text=True, env=preview_env())
    if check and result.returncode != 0:
        detail = (result.stderr or result.stdout).strip()
        raise SystemExit(f"ps5_drive {' '.join(args)} 失败：{detail}")
    return result.stdout.strip()


def elements():
    """当前页面可点的元素：focusKey -> 矩形中心（逻辑像素）。"""
    found = {}
    for line in drive("snapshot").splitlines():
        match = ELEMENT.search(line)
        if match:
            key, x, y, w, h = match.groups()
            found[key] = (int(x) + int(w) // 2, int(y) + int(h) // 2)
    return found


def tap(key, tries=2):
    """点一下某个 focusKey。走应用自己的命中测试，比 focus + confirm 稳。

    首页滑轨在折叠线以下（y 超过视口高度），直接 click 会返回 "nothing at"。
    点不中就先 focus 把它滚进视口，再按新坐标点一次。
    """
    for _ in range(tries):
        point = elements().get(key)
        if point is None:
            drive("wait", "800")
            continue
        if drive("click", str(point[0]), str(point[1])) == "ok":
            return True
        drive("focus", key, check=False)
        drive("wait", "600")
        point = elements().get(key)
        if point and drive("click", str(point[0]), str(point[1])) == "ok":
            return True
    return False


def first_card(tries=20):
    """等清单从 NAS 拉回来，返回第一张游戏卡片的 focusKey。

    启动后前几秒界面还在 splash / 连接中，snapshot 会返回空列表，
    所以这里给到 20 秒——之前只等 8 秒会误报「首页没有游戏卡片」。
    """
    for _ in range(tries):
        for key in elements():
            if CARD_KEY.match(key):
                return key
        drive("wait", "1000")
    return None


def remember(host, port, name):
    """把 NAS 地址写进预览的沙箱，下次启动直接连，不用等广播也不用手输。"""
    SETTINGS.parent.mkdir(parents=True, exist_ok=True)
    data = {}
    if SETTINGS.exists():
        try:
            data = json.loads(SETTINGS.read_text())
        except json.JSONDecodeError:
            data = {}
    data["ps5manager"] = {"host": host, "port": port, "name": name}
    SETTINGS.write_text(json.dumps(data))


def shoot(name, out):
    bmp = out / f"{name}.bmp"
    drive("shot", str(bmp), "full")
    try:
        from PIL import Image
    except ImportError:
        return bmp
    png = bmp.with_suffix(".png")
    Image.open(bmp).save(png)
    bmp.unlink()
    return png


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--host", help="NAS 地址，给了就记住，下次免输")
    parser.add_argument("--port", type=int, default=8280)
    parser.add_argument("--name", default="NAS", help="服务器列表里显示的名字")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--keep", action="store_true", help="截完不关窗口")
    args = parser.parse_args()

    if args.host:
        remember(args.host, args.port, args.name)
        print(f"已记住 NAS 地址 {args.host}:{args.port}")

    args.out.mkdir(parents=True, exist_ok=True)
    print("构建并启动桌面预览（首次要几分钟，之后是增量）…")
    drive("start", "--app-dir", "../app")
    drive("wait", "1500")

    card = first_card()
    drive("wait", "2500")  # 封面走 NAS 缓存，等它们贴上去再截
    shots = [shoot("01-discover", args.out)]

    if card is None:
        print("首页没有游戏卡片：NAS 连不上或清单为空，02-detail 跳过。")
    elif not tap(card):
        print(f"点不到卡片 {card}（可能还在视口外），02-detail 跳过。")
    else:
        drive("wait", "1500")
        shots.append(shoot("02-detail", args.out))
        drive("press", "back")
        drive("wait", "800")

    for key, name in TABS:
        if not tap(key):
            print(f"跳过 {name}：页面上找不到 {key}")
            continue
        drive("wait", "1200")
        shots.append(shoot(name, args.out))

    logs = drive("logs", check=False)
    lines = [line for line in logs.splitlines() if line and not line.startswith(NOISE)]
    suspect = [line for line in lines
               if any(word in line.lower() for word in ("error", "exception", "failed"))]

    print("\n截图：")
    for shot in shots:
        print(f"  {shot}")
    if suspect:
        print("\n日志里可疑的行：")
        for line in suspect[:20]:
            print(f"  {line}")
    else:
        print("\n日志没有 error / exception / failed。")

    if not args.keep:
        drive("stop", check=False)
    else:
        print("\n预览还开着，可以直接用键盘接着点。")


if __name__ == "__main__":
    main()

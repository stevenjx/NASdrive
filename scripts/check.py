#!/usr/bin/env python3
"""改完之后的一条命令：先看还能不能打包，再跑框架自带的单测。

    npm run check              # 约 5 秒
    npm run check -- --smoke   # 再启动预览点五个页面截图（约 40 秒，NAS 要在线）

它只回答「有没有坏」：语法错了、依赖少了、把框架改崩了，这里都会立刻红。
「功能对不对」仍然要看截图或上机——真正的安装桌面端跑不了。
"""

import argparse
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REACT = ROOT / "ps5-react"
ESBUILD = REACT / ".deps/embeddedReact/bridges/quickjs/js/node_modules/.bin/esbuild"
OUT = Path("/tmp/nasdrive-check")

# 上游这两条在 node 22 上失败（runtime 没走被替换的 setInterval），与 app 无关。
KNOWN_FAILURES = {
    "browser capture delivers only its result and cancellation rejects as AbortError",
    "a LAN broadcast resolves with its replies, and an abort cancels it",
}


def run(command, cwd=ROOT, env=None):
    return subprocess.run(command, cwd=cwd, capture_output=True, text=True, env=env)


def check_bundle():
    """esbuild 打一遍：抓 JSX 语法错和解析不到的依赖，比构建快得多。"""
    if not ESBUILD.exists():
        return False, "找不到 esbuild，先跑 npm run setup"
    result = run([str(ESBUILD), "app/index.jsx", "--bundle", "--format=esm",
                  "--external:react", "--external:react/jsx-runtime", "--external:@ps5-react/core",
                  "--loader:.ttf=file", "--loader:.png=file", "--loader:.wav=file",
                  "--loader:.json=json", f"--outdir={OUT}"])
    if result.returncode != 0:
        lines = (result.stderr or result.stdout).strip().splitlines()
        # 字体那条 sideEffects 警告每次都出现，截到它之前就行。
        cut = next((index for index, line in enumerate(lines) if line.startswith("▲")), len(lines))
        return False, "\n".join(lines[:min(cut, 12)])
    return True, "打包通过"


def test_files():
    files = []
    for pattern in ("tools/tailwind/*.test.mjs", "runtime/js/motion/*.test.mjs",
                    "runtime/js/focus/*.test.mjs", "runtime/js/*.test.mjs"):
        files += sorted(str(path.relative_to(REACT)) for path in REACT.glob(pattern))
    return files


def check_framework():
    """框架自带的 node --test：动过 ps5-react/ 里的渲染或输入才需要关心。"""
    env = {**os.environ, "PS5_REACT_ER": str(REACT / ".deps/embeddedReact")}
    result = run(["node", "--test", *test_files()], cwd=REACT, env=env)
    output = result.stdout + result.stderr
    passed = failed = 0
    names = []
    for line in output.splitlines():
        if line.startswith("# pass "):
            passed = int(line.split()[-1])
        elif line.startswith("# fail "):
            failed = int(line.split()[-1])
        elif line.startswith("not ok "):
            names.append(line.split(" - ", 1)[-1].strip())
    unexpected = [name for name in names if name not in KNOWN_FAILURES]
    if unexpected:
        return False, f"{passed} 通过，{len(unexpected)} 个失败：" + "；".join(unexpected)
    note = f"{passed} 通过"
    if names:
        note += f"，{len(names)} 个已知失败（node 22 下的 native.test.mjs，与 app 无关）"
    return True, note


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--smoke", action="store_true", help="再跑一遍预览截图冒烟")
    args = parser.parse_args()

    checks = [("打包检查", check_bundle), ("框架单测", check_framework)]
    failures = 0
    for index, (title, check) in enumerate(checks, 1):
        started = time.time()
        ok, message = check()
        spent = time.time() - started
        print(f"[{index}/{len(checks)}] {title} … {message}（{spent:.1f}s）")
        if not ok:
            failures += 1

    if args.smoke and not failures:
        print("[smoke] 启动预览，逐页截图 …")
        result = run([sys.executable, str(ROOT / "scripts/preview-smoke.py")])
        print(result.stdout.strip() or result.stderr.strip())

    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()

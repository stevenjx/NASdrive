<p align="center">
  <a href="https://github.com/stevenjx/NASdrive/releases/latest"><img alt="release" src="https://img.shields.io/github/v/release/stevenjx/NASdrive?label=release&color=2a2a2f"></a>
  <a href="https://github.com/stevenjx/NASdrive/actions/workflows/build.yml"><img alt="build" src="https://img.shields.io/github/actions/workflow/status/stevenjx/NASdrive/build.yml?label=build"></a>
  <img alt="platform" src="https://img.shields.io/badge/PS5-jailbreak-2a2a2f">
  <img alt="languages" src="https://img.shields.io/badge/languages-16-2a2a2f">
</p>

<h1 align="center">NASdrive</h1>

<p align="center"><b>Your NAS game library, on the PS5.</b><br>把 NAS 里的游戏库搬上 PS5 大屏。</p>

NASdrive is a homebrew app for jailbroken PS5 consoles. It talks to
[ps5-manager](https://github.com/stevenjx/ps5-manager) running on your NAS, shows only the games
you actually own, and installs them onto the console with one button — no PC, no USB stick, no
copying files around.

NASdrive 是给已破解 PS5 用的自制应用。它连接 NAS 上的
[ps5-manager](https://github.com/stevenjx/ps5-manager)，只显示你库里真实存在的游戏，
按一下就把 PKG 装进主机——不用开电脑，也不用拷 U 盘。

![游戏库 / Library](docs/screenshots/store.png)

## Features / 主要功能

| | |
|---|---|
| **Auto-discovery**<br>自动发现 NAS | Broadcasts on UDP 48620 at launch. If the NAS runs bridged Docker and the broadcast is lost, type `IP:port` once on the server page. |
| **Only your games**<br>只显示真实存在的游戏 | The manifest comes from ps5-manager. Titles it doesn't know, or whose files are gone from disk, never appear. |
| **Storefront UI**<br>商店式界面 | Spotlight hero, top-rated / new / genre rails, plus a full grid with filter and sort. |
| **Rich detail pages**<br>完整详情页 | Cover, hero art, transparent logo, rating, developer, genres, multi-paragraph description and a screenshot gallery. |
| **Cross-region metadata**<br>跨区共用资料 | HK / EU / US releases share different TitleIDs; a title + platform match falls back to the same entry. |
| **One-tap install**<br>一键安装 | Pulls body → patch → DLC from the NAS in order, hands them to the system installer, then deletes the temp files. |
| **Live speed & ETA**<br>实时速度与剩余时间 | Shows current throughput (`MB/s`) and the estimated time left while downloading and while installing. |
| **Remote install queue**<br>远程安装队列 | Start an install from the ps5-manager web UI; NASdrive picks up the command and reports progress back. |
| **Gamepad first**<br>手柄优先 | <kbd>L1</kbd> <kbd>R1</kbd> switch sections, <kbd>✕</kbd> confirm, <kbd>○</kbd> back. Favourites, search, install queue and file manager all work without a keyboard. |
| **16 languages**<br>16 种语言 | English, Deutsch, Español, Français, Italiano, Nederlands, Português (BR), Русский, 日本語, 简体中文, العربية, فارسی, اردو, हिन्दी, বাংলা, Bahasa Indonesia |

## Screenshots / 截图

| Discover / 首页 | Game detail / 游戏详情 |
|---|---|
| ![首页](docs/screenshots/home.png) | ![详情](docs/screenshots/game.png) |

## Install / 安装

Requires a **jailbroken PS5** with [ShadowMount+](https://github.com/drakmor/ShadowMountPlus)
(auto-mounts `.exfat` images) and [kstuff](https://github.com/EchoStretch/kstuff-lite/releases)
loaded at boot.

需要一台**已破解的 PS5**，并且开机时加载了 ShadowMount+ 与 kstuff。

1. Download `NASdrive.exfat` from [Releases](https://github.com/stevenjx/NASdrive/releases/latest)
   — 从 Releases 下载 `NASdrive.exfat`
2. Copy it into the `homebrew` folder on a USB drive — 复制到 U 盘的 `homebrew` 目录
3. Plug the drive into the PS5; ShadowMount+ mounts and installs it — 插上主机，自动挂载安装
4. Launch **NASdrive** from the home screen — 从主屏幕启动

ps5-manager must be running on the NAS first (`http://NAS_IP:8280/api/overdrive/ping` should
return JSON). NAS 端要先把 ps5-manager 跑起来。

## How it works / 工作原理

```
┌──────────────┐   UDP 48620 broadcast   ┌────────────────────┐
│  PS5         │ ──────────────────────▶ │  NAS               │
│  NASdrive    │ ◀────────────────────── │  ps5-manager :8280 │
│              │   /api/overdrive/*      │                    │
└──────────────┘                         └────────────────────┘
    install PKG ◀──── /download/{id}/{file} ────┘
```

Every cover, icon and screenshot is proxied and cached by the NAS, so the console only ever talks
to one address — no external CDN needed. Protocol details: [docs/PS5MANAGER.md](docs/PS5MANAGER.md).

所有封面、图标、截图都由 NAS 代理并缓存，主机只访问一个地址，不依赖外网。

## Build / 构建

Needs LLVM 18, CMake, Ninja, NASM, Python 3.12+, Node.js and `exfatprogs`.

```bash
npm run setup      # first time: toolchain + Python deps (sudo on Linux)
npm run build      # build and pack NASdrive.exfat
npm run build:app  # build only, output in ps5-react/dist/PPSA99058
npm run preview    # desktop preview window, no PS5 toolchain required
```

CI lives in [.github/workflows/build.yml](.github/workflows/build.yml): pushes to `main` publish a
build artifact, a manual run creates or updates a draft release.

More in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Credits / 致谢

- **Overdrive** — the original PS5 store app this project is derived from. Thanks to its author for
  the storefront layout, the focus and navigation model, and the offline page data that made a
  console-first UI feel right.
  <br>本项目的界面与交互源自 Overdrive，感谢原作者的设计。
- **[MyLuxy/overdrive](https://github.com/MyLuxy/overdrive)** — the decompiled and rebuilt source of
  Overdrive; NASdrive starts from that work. 反编译并重建的 Overdrive 源码，是本项目的起点。
- **[ps5-react](https://github.com/half144/ps5-react)** — React runtime and build toolchain for the
  PS5. PS5 上的 React 运行时与工具链。
- **[ShadowMount+](https://github.com/drakmor/ShadowMountPlus)** — mounts the `.exfat` image.
- **[kstuff](https://github.com/EchoStretch/kstuff-lite)** — required payload on the console.
- **[ps5-manager](https://github.com/stevenjx/ps5-manager)** — the NAS side: library, metadata and
  all the APIs.

NASdrive keeps **none** of Overdrive's online stores, download sources, CDNs or auto-update
channels. It only serves the library you already have on your own NAS.

NASdrive 移除了原版全部在线商店、下载源、CDN 与自动更新，只做局域网里的自家游戏库。

`ps5-react/` is licensed GPL-3.0-or-later and ships its own `LICENSE`, `LICENSE-ATTRIBUTION` and
`NOTICE`; dependency notices are copied into `notices/` at build time, listed in
`ps5-react/docs/DEPENDENCIES.md`.

<sub>NASdrive is an unofficial homebrew project, not affiliated with Sony Interactive
Entertainment. PlayStation and PS5 are trademarks of Sony Interactive Entertainment.</sub>

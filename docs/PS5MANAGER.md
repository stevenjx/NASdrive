# 本地商店：只装 NAS 上的游戏

NASdrive 是**局域网 NAS 商店**，不是在线商店：

- 没有在线商品、下载源（CDN / Archive.org / 网盘）、浏览器验证，也没有自动更新
- 商品来源只有一个：局域网里 [ps5-manager](https://github.com/stevenjx/ps5-manager) 的库
- 选中游戏后从 NAS 拉取 PKG，交给主机安装服务；装完立即删除临时文件
- Discover / Spotlight / 滑轨 / 榜单 / 网格 / 详情页 / 媒体画廊的布局与交互保留

## 它怎么工作

```
┌──────────────┐  ① UDP 广播 :48620        ┌────────────────┐
│  PS5         │ ────────────────────────▶ │  NAS           │
│  NASdrive    │ ◀──────────────────────── │  ps5-manager   │
│              │  ② JSON 应答（端口/名称）  │  beacon        │
│              │                           │                │
│              │  ③ GET /api/overdrive/ping │                │
│              │  ④ GET .../manifest       │  SQLite 游戏库  │
│              │  ⑤ GET .../releases/{id}  │                │
│              │                           │                │
│              │  ⑥ GET /download/{id}/... │                │
│              │ ◀──────────────────────── │  PKG 文件       │
└──────┬───────┘                           └────────────────┘
       │ ⑦ Packages.install(path)
       ▼
  主机安装服务（payload loader :9021）
```

1. **发现**：`LocalNetwork.broadcast` 向 `255.255.255.255:48620` 发
   `NASDRIVE/2 DISCOVER ps5-manager`，beacon 原路回
   `{service, api, name, http_port, manifest_path}`。拿到地址后还要用
   `/api/overdrive/ping` 复核 `service == "ps5-manager"`，避免同网段别的服务占用端口时被误认。
2. **清单**：`/api/overdrive/manifest` 返回 NAS 上**真实存在**的 PS5 / PS4 本体，带封面 / Hero /
   Logo / 类型 / 评分 / 首段简介。客户端把相对素材地址拼上实际连通的 host，灌进内存目录。
   完整段落、截图与包清单在打开详情页时由 `/api/overdrive/games/{TitleID}` 补齐，
   这样上千款游戏的清单也不会超过客户端单次响应上限（4 MiB）。
3. **安装**：`/api/overdrive/releases/{TitleID}` 返回「本体 → 补丁 → DLC」顺序的直链，
   逐个下载到 `<盘>/nasdrive-install/{TitleID}/`，再交给 `Packages.install`。
   每个包装完立即删除，不会长期占两份空间。

发现顺序：上次成功的地址（`settings.json` 的 `ps5manager` 字段，3 秒超时）→ UDP 广播 →
手动填写的 `IP:端口`。桥接网络的 Docker 收不到广播时，用服务器页的「手动地址」即可。

## 游戏介绍与跨区匹配

简介与截图有**两个同源副本**，任一个都能单独工作：

| 位置 | 用途 |
|---|---|
| `app/data/pages/{TitleID}.json`（随应用打包，1960 份，1751 份有内容） | 离线兜底，详情页首帧即可显示 |
| NAS 的 `config/overdrive_games/{TitleID}.json`（ps5-manager 提供） | 可通过 `/api/overdrive/games/{id}` 下发，用户更新后无需重新打包应用 |

两者字段一致（`about` / `shots` / `summary`），匹配逻辑也一致——ps5-manager 用 Go
（`internal/meta/overdrive.go` 的 `NASdriveGameFor`），客户端用 JS（`app/nas/pages.js`）：

1. **TitleID 直接命中**（同区版本）
2. **规范化标题 + 平台**：去掉 `™ ® ©`、撇号、标点、大小写差异，以及文件名里的
   `(USA)` / `(Europe)` / `[CUSA03041]` 等区域标签
3. **去掉版本后缀的核心标题 + 平台**（Deluxe / Ultimate / Gold / GOTY / 豪华版 / 年度版…）
4. **任意平台同名**（仅当该标题在索引里唯一）

`game.nas.originalTitle` 是 ps5-manager 返回的原始文件名标题；当 NAS 上显示的是中文名
（如「荒野大镖客 2」）时，用它匹配到英文介绍条目。匹配仍要求平台一致，
避免 PS4 的介绍套到 PS5 版本上；`Remastered` / `Remake` 不当版本后缀处理。

详情页的取数流程：

1. 同步读取本地页面 → 立即渲染（不会先空一块）
2. 同时请求 `/api/overdrive/games/{id}`（NAS 侧同样会做跨区匹配）
3. 段落取**更全的一份**（数量相同则保留本地）——用户更新过 NAS 上的
   `overdrive_games` 后，新内容会自动生效
4. 截图**优先用 NAS 的** `/api/overdrive/art/{id}?kind=screenshot&i=N`：素材由 NAS 抓取并缓存，
   主机只需要访问 NAS 一个地址；只有 NAS 没有截图时才用本地页面里的原始 CDN 地址

> 因此即使主机完全不联外网，详情页的封面、Hero、Logo 与截图也能正常显示——
> 前提是 NAS 至少成功抓过一次这些素材（之后按内容哈希命中本地缓存）。

页面按需读取并缓存，Spotlight 的第一段简介也来自这份数据。应用内置的页面索引由
`scripts/build-pages-index.py` 生成：它读取 `app/data/pages/*.json`，标题取自
`../ps5-manager/config/overdrive_games`，缺失时可用 `--catalog` 从旧 catalog 补。

```bash
python3 scripts/build-pages-index.py            # 重建本地页面索引
```

## 前提

- PS5 已越狱，且 **payload loader 在 9021 端口**（etaHEN 等）——`Packages.install` 依赖它。
  没有 loader 时安装会报错，浏览和下载不受影响。
- ps5-manager 为包含 beacon 的版本（`DISCOVERY_PORT` 默认 `48620`）。
- 两者在同一局域网；容器需要 `network_mode: host` 才能收到广播。

## 代码结构

| 文件 | 作用 |
| --- | --- |
| `app/nas/api.js` | 三个 HTTP 接口 + 超时 + 身份校验 + 素材地址拼接 |
| `app/nas/discovery.js` | UDP 发现、缓存地址、手动地址解析、`findServer` |
| `app/nas/model.js` | manifest 条目 → 现有卡片 / 详情页能渲染的 game 形状 |
| `app/nas/detail.js` | 详情页按需拉取完整简介与截图（带缓存与库版本失效） |
| `app/nas/pages.js` | 本地介绍索引、跨区标题匹配、页面读取与合并 |
| `app/nas/library.js` | Provider：发现 → 拉清单 → `setLibrary`，对外暴露状态与操作 |
| `app/nas/install.js` | 安装队列（下载 + 安装状态机、选盘、空间检查、取消、清理） |
| `app/nas/queue.js` | 队列单例 + `useInstalls` 订阅 hook |
| `app/nas/ServerScreen.jsx` | 连接页 / 服务器设置页（扫描、手动地址、库统计、刷新） |
| `app/state/catalog.js` | 内存目录：索引、类型、筛选面、排序、相关推荐（导出名与旧 catalog 一致） |

界面层的改动只有"数据来源"：

- `app/browse/*`：Spotlight / 滑轨 / 榜单 / 类型专区改为按库版本重算
- `app/game/InstallButton.jsx`：详情页主按钮，外观沿用旧下载按钮，内部走安装队列
- `app/downloads/DownloadsScreen.jsx`：下载页改为「安装」页（进行中 / 已停止 / 已安装）
- `app/ui/Header.jsx`、`app/ui/useSections.js`：NAS 入口改为「服务器」，L1/R1 顺序不变

## 构建与安装

```bash
npm run setup      # 首次
npm run preview    # 桌面预览（安装会提示"需要 PS5"，因为安装依赖主机）
npm run build      # 产出 NASdrive.exfat + update.zip
```

`npm run build` 后按上游 README 的方式把 `.exfat` 放进 U 盘 `homebrew/` 目录安装。
也可以用 fork 的 GitHub Actions 手动触发 `Build` 工作流，产物在草稿 release 里。

## 排错

| 现象 | 原因 / 处理 |
| --- | --- |
| 一直停在"正在查找 NAS" | NAS 没开、不在同一网段，或容器不是 host 网络；`printf 'NASDRIVE/2 DISCOVER ps5-manager' \| nc -u -w1 <NAS_IP> 48620` 手工验证，或直接手动填地址 |
| 提示"该地址有服务应答，但不是 ps5-manager" | 8280 被别的服务占用，或 ps5-manager 没起来 |
| 找到了服务器但库是空的 | ps5-manager 里还没有 PS5 / PS4 的 PKG，或扫描目录没配对 |
| 下载很快失败 | `/api/overdrive/releases` 里的 `url` 用的是 `EXTERNAL_IP`；NAS 上留空时会回退到请求的 Host，一般无需配置 |
| 安装报错 / 一直 0% | 没有 payload loader（9021），或 loader 版本不支持 PKG 安装 |
| 封面不显示 | 封面走 `/api/overdrive/cover/{id}`，确认 PS5 能访问该地址；不显示时会退回纯色块 + 标题 |
| 游戏有封面但没有截图 / 简介 | 该游戏还没被刮削；在 ps5-manager 里对它执行一次刮削，或在 `config/overdrive_games/` 放一份 JSON |

日志：应用把 `[nas]` / `[overdrive]` 前缀的行写进 `app.log`（同上游的日志位置），
桌面预览则直接输出到终端。

## 可以继续做的

- **流式安装**：PS5 的 bgft 支持从 URL 直接装，能省掉本地那份临时文件；
  需要给 `@ps5-react/core` 加一个 `Packages.installFromURL` 原生接口。
- 多台 ps5-manager 时在服务器页切换（`discoverServers` 已经返回全部结果）。
- 库内搜索已经可用；可以再加按「最近入库」排序（manifest 已有 `updated_at`）。
- 补丁、DLC 单独勾选安装（`releases` 已经按 `kind` 区分）。

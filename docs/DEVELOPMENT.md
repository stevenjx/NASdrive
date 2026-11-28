# 开发指南

日常只有三件事：改 `app/` 下的代码、用桌面预览看效果、构建成 `.exfat` 上机验证。

## 环境

```bash
npm run setup     # 首次：编译工具链 + Python 依赖（Linux 会要 sudo）
npm run preview   # 桌面预览窗口，不需要 PS5 工具链
npm run dev       # 开发用：改 app/ 下的文件，保存后约 2 秒窗口就刷新
npm run dev:full  # 兜底：每次保存都完整重建（约 18 秒），改 native/ 时要它
```

`npm run dev` 只重新打包 JS，不重跑 cmake——预览进程是 `ps5-react-preview <bundle.js>`，
bundle 是运行时读的，所以改 `app/` 下的代码不需要重编二进制。它还会把焦点放回改动前的
那个元素，省得每次重新点。改了 `ps5-react/native` 或 `runtime` 才需要完整构建（脚本会自己判断）。

保存的代码有语法错误时，它会打印 esbuild 的报错但不会退出，改好再保存就恢复。

自检：

```bash
cd ps5-react && python3 tools/cli.py doctor
```

构建镜像需要 LLVM 18、CMake、Ninja、NASM、`curl`、`unzip`、`zip`。Linux 另外要 `exfatprogs`；
macOS 走系统的 `hdiutil` + `newfs_exfat`，**不需要 root，也不需要 exfatprogs**：

```bash
npm run build     # 交叉编译 + 打包，产物是仓库根目录的 NASdrive.exfat
```

如果报 `CMakeCache.txt directory ... is different`，说明 `.build/app/ps5` 是从别的目录带过来的
旧缓存，删掉它重来即可：`rm -rf ps5-react/.build/app/ps5`。

`ps5-react/dist/PPSA99058` 是**增量覆盖**的，构建不会清理旧文件。所以如果 `NASdrive.exfat`
莫名变大，先看这个目录里有没有不该有的东西：exFAT 每个文件至少占一个 64 KiB 簇，
几百个小 JSON 就能让镜像胖上百 MB（从 Overdrive 复制仓库时带进过 1960 个旧商店 JSON，
就是靠这个把 318 MB 的包撑到 441 MB）。

## 代码地图

| 文件 | 职责 |
| --- | --- |
| `app/index.jsx` | 路由：browse / game / search / files / installs / server |
| `app/nas/discovery.js` | UDP 广播发现、缓存地址、手动地址 |
| `app/nas/api.js` | 四个接口与超时、响应上限 |
| `app/nas/library.js` | 启动流程：发现 → 拉清单 → 灌进目录 |
| `app/nas/model.js` | manifest 条目 → 卡片 / 详情页的数据形状 |
| `app/nas/detail.js` | 详情页取数（本地页面 + NAS 详情，取更全的一方） |
| `app/nas/pages.js` | 离线介绍索引 + 跨区标题匹配 |
| `app/nas/install.js` | 安装队列：选盘、空间检查、下载、安装、清理 |
| `app/state/catalog.js` | 运行时目录（筛选 / 排序 / 相关推荐） |
| `app/ui/Header.jsx`、`app/ui/useSections.js` | 导航入口、L1/R1 分区顺序 |
| `app/ui/Legend.jsx` | 底部按键提示 |
| `app/i18n/locales/*.json` | 文案，至少同步 `en.json` 与 `zh-Hans.json` |

## 数据从哪来

应用里没有商品数据：一切来自 `ps5-manager` 的 `/api/overdrive/*`。
唯一随应用打包的是 `app/data/pages/`（离线游戏介绍），它按 TitleID 优先、
标题 + 平台兜底来匹配 NAS 上的游戏，因此港 / 欧 / 美版本共用一份介绍。

改过 `app/data/pages/` 之后重建索引：

```bash
python3 scripts/build-pages-index.py
```

## 预览里能测什么

桌面预览跑的是同一份 JS：

- **能测**：发现流程、清单、卡片网格、详情页、筛选排序、安装面板与各种错误态
- **测不了**：真正的安装。桌面端 `Packages.install` 固定失败，最后一步必须上真机

日志统一带 `[nas]` 前缀，PS5 上写进应用的 `app.log`：

```bash
grep '\[nas\]' app.log
```

## 本机冒烟

改完 `app/` 先跑一遍，不用每次上机：

```bash
python3 scripts/preview-smoke.py --host 10.10.10.252   # 首次：顺手记住 NAS 地址
python3 scripts/preview-smoke.py                       # 之后直接跑
```

它启动预览、依次点进首页 / 详情 / 安装 / 服务器 / 文件页各截一张 1920×1080 图到
`ps5-react/.build/preview-shots/`，再把日志里的 error / exception / failed 挑出来。
`--keep` 截完不关窗口，可以接着用键盘手动点。

窗口里的键位就是手柄：方向键 = 十字键，<kbd>Enter</kbd> = ✕，<kbd>Backspace</kbd> = ○，
<kbd>Q</kbd>/<kbd>E</kbd> = L1/R1，<kbd>Esc</kbd> 退出。

## 提交前

```bash
# 1) 应用能打包（最快的语法 / 依赖检查）
./ps5-react/.deps/embeddedReact/bridges/quickjs/js/node_modules/.bin/esbuild \
  app/index.jsx --bundle --format=esm \
  --external:react --external:react/jsx-runtime --external:@ps5-react/core \
  --loader:.ttf=file --loader:.png=file --loader:.wav=file --loader:.json=json \
  --outdir=/tmp/nasdrive-check

# 2) 协议相关改动，配套跑一遍 NAS 端
cd ../ps5-manager && go test ./...
```

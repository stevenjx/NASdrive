// 详情页主按钮：从 NAS 直接安装到本机。
//
// 外观与旧商店的下载按钮一致：408×72 白色胶囊 + 进度填充 + 状态行 + 两行选择项。
// 内部换成 nas/install 队列：下载 PKG → 交给主机安装服务 → 删除临时文件。

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useRef, useState } from 'react';
import { Choice, TextAction } from './Choice.jsx';
import { ProblemNote } from './DownloadProblem.jsx';
import { formatPercent2 } from '../i18n/core.js';
import { useT } from '../i18n/index.js';
import { installQueue, useInstalls } from '../nas/queue.js';
import { driveName, canReadPackage, storageRoots } from '../state/downloads.js';
import { useNavActions } from '../state/nav.jsx';
import { formatBytes, formatDuration, formatSpeed } from '../state/size.js';
import { MARGIN2 } from '../state/space.js';
import { useFreeSpace } from './useFreeSpace.js';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { glide } from '../ui/ProgressBar.jsx';
import { Shine } from '../ui/Shine.jsx';
import { colors } from '../ui/colors.js';
import { EASE_OUT } from '../ui/ease.js';
import { FocusScope, Text, View, motion } from '@ps5-react/core';

  var WIDTH6 = 272;
  var BUSY = ["preparing", "downloading", "installing"];
  var INK = { dark: { color: "#0d0d0f" }, light: { color: "#f2f2f3" } };

  function Label({ text, amount, dark }) {
    const ink = dark ? INK.dark : INK.light;
    return /* @__PURE__ */ (0, jsxs)(View, { style: [{ height: 72, width: 408, flexDirection: "row", alignItems: "center", paddingHorizontal: 30 }, amount ? { justifyContent: "space-between" } : { justifyContent: "center" }], children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
        /* @__PURE__ */ (0, jsx)(Icon, { name: dark ? "download" : "download", size: 16, color: dark ? colors.accentFg : colors.fg }),
        /* @__PURE__ */ (0, jsx)(Text, { style: [{ fontFamily: "Inter-Regular", fontSize: 23 }, ink], children: text })
      ] }),
      amount ? /* @__PURE__ */ (0, jsx)(Text, { style: [{ fontFamily: "Inter-Regular", fontSize: 23 }, ink], children: amount }) : null
    ] });
  }

  function errorText(t, code, fallback) {
    switch (code) {
      case "no-space":
        return t("nas.error.noSpace");
      case "not-ps5":
        return t("nas.error.notPs5");
      case "no-releases":
        return t("nas.error.noReleases");
      default:
        return fallback || t("nas.error.generic");
    }
  }

  // 选盘那一行与展开列表共用的说明。扩展盘上不落包（主机自己去 NAS 取），写「直装」比写
  // 剩余空间有用——那里根本不会写入；「保存到」三个字也就跟着不适用了。
  function driveDetail(t2, option, free) {
    if (!canReadPackage(option)) return [driveName(option), t2("download.direct")].join(" \xB7 ");
    return [driveName(option), free != null ? t2("download.free", { size: formatBytes(free) }) : ""].filter(Boolean).join(" \xB7 ");
  }

  // 选盘列表的一行：和 Choice 同一套边框，右端换成勾。
  function StorageRow({ game, option, index, free, checked, autoFocus, onPress }) {
    const t2 = useT();
    const detail = driveDetail(t2, option, free);
    return /* @__PURE__ */ (0, jsxs)(View, {
      focusKey: `download-drive:${game.id}:${index}`,
      autoFocus,
      onPress,
      style: (_state) => [
        { position: "relative", flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 9, borderWidth: 2, borderColor: checked ? "#3d3d45" : "#2a2a2f", paddingHorizontal: 18, paddingVertical: 12 },
        _state.focused ? { backgroundColor: "#212125" } : null
      ],
      children: [
        /* @__PURE__ */ (0, jsx)(FocusRing, {}),
        /* @__PURE__ */ (0, jsx)(Text, { style: { flex: 1, fontFamily: "Inter-Regular", fontSize: 21, color: checked ? "#f2f2f3" : "#a3a3ab", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, children: detail }),
        checked ? /* @__PURE__ */ (0, jsx)(Icon, { name: "check", color: colors.fg }) : null
      ]
    });
  }

  export function InstallButton({ game, start, nextDown }) {
    const t2 = useT();
    const jobs = useInstalls();
    const { push, focusLater } = useNavActions();
    const [roots] = useState(() => {
      try {
        return storageRoots();
      } catch {
        return ["/data"];
      }
    });
    const [storage, setStorage] = useState(0);
    // 安装位置：按 X 展开列表，上下选。原来是按一次换一块盘，盘多了就得按好几下，
    // 而且看不到还有哪些盘、每块还剩多少。
    const [picking, setPicking] = useState(false);
    const [failure, setFailure] = useState("");
    const free = useFreeSpace(roots, "idle", true);
    const root = roots[storage] ?? roots[0];

    const mine = jobs.filter((job) => job.gameId === game.id);
    const job = mine.find((item) => item.phase === "queued" || BUSY.includes(item.phase)) ?? mine[0] ?? null;
    const running = job && BUSY.includes(job.phase);
    const queued = job?.phase === "queued";
    const done = job?.phase === "done";
    const failed = job?.phase === "error";
    const fraction = job ? Math.max(0, Math.min(1, job.fraction || 0)) : 0;
    const need = game.sizeBytes || 0;
    // 扩展盘上不落包，没有「装不下」这回事（游戏装到哪由主机自己的默认位置决定）。
    const lacking = !job && need > 0 && canReadPackage(root) && free[storage] != null && free[storage] < need + MARGIN2;

    // 收起列表并把焦点放回「保存到」那一行：展开的行一消失，焦点就没人接了。
    const closePicker = () => {
      setPicking(false);
      focusLater(`download-storage:${game.id}`);
    };
    const begin = () => {
      setFailure("");
      // 把选中的盘一起交给队列：临时包就落在那块盘上，装完再删掉。
      installQueue.start(game, root).catch((error) => setFailure(errorText(t2, error?.code || "", error?.message || String(error))));
    };
    const latest = useRef(null);
    latest.current = { begin, idle: !job };
    useEffect(() => {
      if (!start) return void 0;
      const id = setTimeout(() => {
        if (latest.current?.idle) latest.current.begin();
      }, 0);
      return () => clearTimeout(id);
    }, []);

    const label = done
      ? t2("nas.installed")
      : failed
        ? t2("nas.retryInstall")
        : queued
          ? t2("nas.button.queued")
          : running
            ? t2(`nas.button.${job.phase}`)
            : t2("nas.install");
    const amount = running ? formatPercent2(Math.floor(fraction * 100)) : queued ? t2("nas.button.queued") : null;
    const hidden = (1 - fraction) * WIDTH6;
    const problem = failure
      ? { title: failure, action: "" }
      : lacking
        ? { title: t2("nas.error.noSpace"), action: t2("nas.needSpace", { size: formatBytes(need + MARGIN2) }) }
        : failed
          ? { title: errorText(t2, job.errorCode, job.error), action: t2("nas.retryInstall") }
          : null;
    const packages = [
      t2("nas.packages", { count: game.nas.packageCount }),
      game.nas.hasPatch ? t2("nas.patch") : "",
      game.nas.hasDlc ? t2("nas.dlc") : "",
    ].filter(Boolean).join(" \xB7 ");
    // 按钮里的百分比看不出还剩多久，这一行补上速度与预计剩余时间。
    // 只在真正搬运数据时出现，其它阶段不占位。
    const transferring = running && (job.phase === "downloading" || job.phase === "installing");
    const eta = transferring ? formatDuration(job.eta) : "";
    const transfer = transferring
      ? [formatSpeed(job.speed), eta ? t2("downloads.timeLeft", { time: eta }) : ""].filter(Boolean).join(" \xB7 ")
      : "";

    // 安装位置那一行只有在多块盘时才可聚焦，单盘时就别把手柄往不存在的焦点上引。
    const below = roots.length > 1 ? `download-storage:${game.id}` : nextDown;

    return /* @__PURE__ */ (0, jsxs)(View, { style: { width: 408, gap: 12 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { onPress: running || queued || done ? undefined : begin, autoFocus: true, focusKey: `download:${game.id}`, nextFocusDown: below, style: (_state) => [
        { position: "relative", height: 72, width: 408, borderRadius: 9 },
        running || queued ? { backgroundColor: "#212125" } : [{ backgroundColor: "#f2f2f3" }, _state.focused ? { backgroundColor: "#fff" } : null]
      ], children: [
        /* @__PURE__ */ (0, jsxs)(
          motion.View,
          {
            style: { overflow: "hidden", borderRadius: 9 },
            initial: false,
            animate: { scale: done ? 1.035 : 1 },
            transition: { duration: 0.225, ease: EASE_OUT },
            children: [
              /* @__PURE__ */ (0, jsx)(Label, { text: label, amount, dark: !running && !queued }),
              running && /* @__PURE__ */ (0, jsx)(
                motion.View,
                {
                  style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden", backgroundColor: "#f2f2f3" },
                  initial: { x: -WIDTH6 },
                  animate: { x: -hidden },
                  transition: glide,
                  children: /* @__PURE__ */ (0, jsx)(motion.View, { initial: { x: WIDTH6 }, animate: { x: hidden }, transition: glide, children: /* @__PURE__ */ (0, jsx)(Label, { text: label, amount, dark: true }) })
                }
              ),
              /* @__PURE__ */ (0, jsx)(Shine, { width: WIDTH6 })
            ]
          }
        ),
        /* @__PURE__ */ (0, jsx)(FocusRing, {})
      ] }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between" }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", lineHeight: 30 }, children: done ? t2("nas.phase.done") : failed ? t2("nas.phase.error") : running ? t2(`nas.phase.${job.phase}`, { step: job.step, steps: job.totalSteps }) : t2("nas.ready") }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", lineHeight: 30 }, children: need ? formatBytes(need) : "" })
      ] }),
      transfer ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#a3a3ab", lineHeight: 30 }, children: transfer }) : null,
      problem ? /* @__PURE__ */ (0, jsx)(ProblemNote, { title: problem.title, action: problem.action }) : null,
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 6 }, children: [
        /* @__PURE__ */ (0, jsx)(
          Choice,
          {
            focusKey: `download-storage:${game.id}`,
            nextFocusDown: picking ? `download-drive:${game.id}:0` : job ? `download-queue:${game.id}` : nextDown,
            selected: picking,
            onPress: roots.length > 1 ? () => (picking ? closePicker() : setPicking(true)) : null,
            text: canReadPackage(root)
              ? [t2("download.saveTo", { drive: driveName(root) }), free[storage] != null ? t2("download.free", { size: formatBytes(free[storage]) }) : ""].filter(Boolean).join(" \xB7 ")
              : driveDetail(t2, root, free[storage])
          }
        ),
        // 展开的列表就地长在这一行下面：详情页整个在 ScrollView 里，绝对定位的下拉会被滚动容器挡住、也拿不到焦点。
        picking && roots.length > 1 ? /* @__PURE__ */ (0, jsx)(FocusScope, { trap: true, wrap: true, onBack: () => (closePicker(), true), children: /* @__PURE__ */ (0, jsx)(View, { style: { gap: 6 }, children: roots.map((option, index) => /* @__PURE__ */ (0, jsx)(
          StorageRow,
          {
            game,
            option,
            index,
            free: free[index],
            checked: index === storage,
            autoFocus: index === storage,
            onPress: () => {
              setStorage(index);
              closePicker();
            }
          },
          option
        )) }) }) : null
      ] }),
      /* @__PURE__ */ (0, jsx)(Choice, { text: packages }),
      job ? /* @__PURE__ */ (0, jsx)(TextAction, { focusKey: `download-queue:${game.id}`, nextFocusDown: nextDown, text: t2("download.openQueue"), onPress: () => push({ name: "downloads" }, `download-queue:${game.id}`) }) : null
    ] });
  }

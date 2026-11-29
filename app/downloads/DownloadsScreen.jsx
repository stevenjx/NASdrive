// 安装页：队列、进度、历史。
//
// 视觉沿用旧商店的下载页（左侧任务列表 + 右侧存储面板），
// 数据换成 NAS 安装队列：一次一款、装完自动开始下一款。

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useRef, useState } from 'react';
import { formatPercent2 } from '../i18n/core.js';
import { useT } from '../i18n/index.js';
import { installQueue, useInstalls } from '../nas/queue.js';
import { getGame } from '../state/catalog.js';
import { driveName, storageRoots } from '../state/downloads.js';
import { useNavActions } from '../state/nav.jsx';
import { formatBytes, formatDuration, formatSpeed } from '../state/size.js';
import { Button2 } from '../ui/Button.jsx';
import { ButtonHints } from '../ui/ButtonHints.jsx';
import { Cover } from '../ui/Cover.jsx';
import { Icon } from '../ui/Icon.jsx';
import { HINT } from '../ui/Legend.jsx';
import { ProgressBar } from '../ui/ProgressBar.jsx';
import { logical } from '../ui/scale.js';
import { colors } from '../ui/colors.js';
import { FileSystem, FocusScope, ScrollView, Text, View } from '@ps5-react/core';

  var LIVE = ["queued", "preparing", "downloading", "installing"];
  // 封面和右侧文字块等高：标题 42 + 进度条 6 + 明细 30，加两道 15 的间距正好 108。
  // 原来是 54×72，卡片左侧空出一大块，看着像封面没加载出来。
  var THUMB = { width: 72, height: 108, borderRadius: 6 };
  var LIST_HINTS = [
    HINT.select,
    { button: "square", label: "installs.hint.cancel" },
    { button: "triangle", label: "hints.gamePage" },
    HINT.back
  ];
  var EMPTY_HINTS = [HINT.select, HINT.back];
  var EMPTY_KEY = "downloads:empty";
  var PANEL_KEY = "downloads:panel";

  function phaseText(t, job) {
    switch (job.phase) {
      case "queued":
        return t("nas.phase.queued");
      case "preparing":
        return t("nas.phase.preparing");
      case "downloading":
        return t("nas.phase.downloading", { step: job.step, steps: job.totalSteps });
      case "installing":
        return t("nas.phase.installing", { step: job.step, steps: job.totalSteps });
      case "done":
        return t("nas.phase.done");
      case "cancelled":
        return t("nas.phase.cancelled");
      default:
        return t("nas.phase.error");
    }
  }

  function summary(t, jobs) {
    const count = (states) => jobs.filter((job) => states.includes(job.phase)).length;
    return [
      [count(LIVE), "installs.summary.active"],
      [count(["done"]), "installs.summary.done"],
      [count(["error", "cancelled"]), "installs.summary.failed"]
    ]
      .filter(([n]) => n > 0)
      .map(([n, key]) => t(key, { count: n }))
      .join(" \xB7 ");
  }

  function Row({ job, autoFocus, onOpen, onFocus }) {
    const t = useT();
    const game = getGame(job.gameId) ?? { title: job.title, art: {} };
    const running = LIVE.includes(job.phase);
    // 主机开始装之后就停不下来了，这个阶段不给取消按钮，免得按下去没反应。
    const cancellable = running && job.phase !== "installing";
    const fraction = Math.max(0, Math.min(1, job.fraction || 0));
    const done = job.phase === "done";
    const failed = job.phase === "error" || job.phase === "cancelled";
    const transferring = job.phase === "downloading" || job.phase === "installing";
    const amount = transferring ? formatPercent2(Math.floor(fraction * 100)) : "";
    // 速度与剩余时间只在真正搬运数据时才有意义；排队/准备阶段显示出来只会是 0。
    const speed = transferring ? formatSpeed(job.speed) : "";
    const eta = transferring ? formatDuration(job.eta) : "";
    const detail = [phaseText(t, job), amount, speed, eta ? t("downloads.timeLeft", { time: eta }) : ""]
      .filter(Boolean)
      .join(" \xB7 ");
    return (
      <View style={{ overflow: "hidden", borderRadius: 18, borderWidth: 2, borderColor: "#2a2a2f", backgroundColor: "#17171a" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 30, paddingHorizontal: 30, paddingVertical: 24 }}>
          <Cover game={game} label={false} style={THUMB} />
          <View style={{ flex: 1, gap: 15 }}>
            <View style={{ width: 870, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
              <Text style={{ width: 540, fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 600, color: "#f2f2f3", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 42, letterSpacing: -0.68 }}>
                {job.title}
              </Text>
              <Text style={{ width: 315, textAlign: "end", fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }}>
                {[job.titleId, job.sizeBytes ? formatBytes(job.sizeBytes) : ""].filter(Boolean).join(" \xB7 ")}
              </Text>
            </View>
            {/* ProgressBar 按 1280 基准换算（内部 px()），这里传的是渲染像素宽度，要先用 logical() 折回去，
                否则 870 会被放大 1.5 倍盖住右侧的按钮。 */}
            <ProgressBar fraction={done ? 1 : fraction} width={logical(870)} active={job.phase === "downloading" || job.phase === "installing"} />
            <Text style={{ width: 870, fontFamily: "Inter-Regular", fontSize: 21, color: failed ? "#f2f2f3" : "#a3a3ab", numberOfLines: failed ? 3 : 2, ellipsizeMode: "tail", lineHeight: 30 }}>
              {failed && job.error ? job.error : detail}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Button2
              variant="secondary"
              icon={cancellable ? "x" : running ? "download" : done ? "circleCheck" : "restart"}
              label={cancellable ? t("nas.cancel") : running ? t("nas.button.installing") : done ? t("nas.installed") : job.game ? t("nas.retryInstall") : t("nas.phase.cancelled")}
              style={{ width: 198 }}
              autoFocus={autoFocus}
              focusKey={`downloads:${job.id}`}
              onFocus={onFocus}
              onPress={cancellable ? () => installQueue.cancel(job.id) : running || done || !job.game ? undefined : () => installQueue.retry(job.id)}
            />
            <Button2
              variant="secondary"
              icon="delete"
              focusKey={`downloads-remove:${job.id}`}
              onFocus={onFocus}
              onPress={() => installQueue.remove(job.id)}
            />
          </View>
        </View>
        <View style={{ flexDirection: "row", borderTopWidth: 2, borderColor: "#2a2a2f" }}>
          <View
            focusKey={`downloads-open:${job.id}`}
            onPress={() => onOpen(job)}
            style={(state) => [
              { height: 62, flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 30 },
              state.focused ? { backgroundColor: "#212125" } : null
            ]}
          >
            <Icon name="chevronRight" size={14} color={colors.muted} />
            <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#a3a3ab" }}>{t("downloads.action.gamePage")}</Text>
          </View>
          {job.file ? (
            <Text style={{ maxWidth: 640, paddingHorizontal: 30, paddingVertical: 18, fontFamily: "JetBrainsMono-Regular", fontSize: 18, color: colors.subtle, numberOfLines: 1, ellipsizeMode: "tail" }}>
              {job.file}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }

  function Section({ title, jobs, first, onOpen, onFocus }) {
    const t = useT();
    if (!jobs.length) return null;
    return (
      <View style={{ gap: 18 }}>
        <Text style={{ paddingHorizontal: 6, fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#8a8a94", letterSpacing: 1 }}>
          {`${t(title)}  ${jobs.length}`}
        </Text>
        {jobs.map((job) => (
          <Row key={job.id} job={job} autoFocus={job === first} onOpen={onOpen} onFocus={() => onFocus(job)} />
        ))}
      </View>
    );
  }

  function Drive({ root, focusKey }) {
    const t = useT();
    let usage = null;
    try {
      usage = FileSystem.diskUsage(root);
    } catch {
    }
    return (
      <View focusable focusKey={focusKey} style={(state) => [{ gap: 12, borderRadius: 12, padding: 12 }, state.focused ? { backgroundColor: "#212125" } : null]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f2f3", lineHeight: 30 }}>{driveName(root)}</Text>
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#a3a3ab", lineHeight: 30 }}>
            {usage ? t("download.free", { size: formatBytes(usage.free) }) : t("downloads.panel.unavailable")}
          </Text>
        </View>
        <ProgressBar fraction={usage?.total ? 1 - usage.free / usage.total : 0} width={256} active={false} />
        {usage ? (
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", lineHeight: 30 }}>
            {t("downloads.panel.used", { used: formatBytes(usage.total - usage.free), total: formatBytes(usage.total) })}
          </Text>
        ) : null}
      </View>
    );
  }

  function Panel() {
    const t = useT();
    let roots = ["/data"];
    try {
      roots = storageRoots();
    } catch {
    }
    return (
      <ScrollView style={{ width: 420 }}>
        <View style={{ gap: 30, paddingBottom: 36 }}>
          <View style={{ gap: 18, borderBottomWidth: 2, borderColor: "#2a2a2f", paddingBottom: 30 }}>
            <Text style={{ paddingHorizontal: 12, fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#8a8a94", letterSpacing: 1 }}>{t("downloads.panel.storage")}</Text>
            {roots.map((root) => <Drive key={root} root={root} focusKey={PANEL_KEY} />)}
          </View>
          <View style={{ gap: 12, borderRadius: 12, padding: 12 }}>
            <Text style={{ fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#8a8a94", letterSpacing: 1 }}>{t("downloads.panel.installing")}</Text>
            <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", lineHeight: 30, width: 256 }}>{t("installs.note")}</Text>
          </View>
        </View>
      </ScrollView>
    );
  }

  export function DownloadsScreen({ onBack, onOpenGame }) {
    const t = useT();
    const jobs = useInstalls();
    const { focusLater } = useNavActions();
    const focused = useRef(null);
    const back2 = () => {
      onBack();
      return true;
    };
    const open = (job) => {
      if (getGame(job.gameId)) onOpenGame(job.gameId, `downloads-open:${job.id}`);
    };
    const onAction = (action) => {
      const job = focused.current && jobs.find((item) => item.id === focused.current.id);
      if (!job) return false;
      if (action === "triangle") open(job);
      else if (action === "square" && LIVE.includes(job.phase)) {
        // 安装阶段停不下来，方块键这时也不做取消，和行内按钮保持一致。
        if (job.phase !== "installing") installQueue.cancel(job.id);
      } else if (action === "square" && !["done"].includes(job.phase)) installQueue.retry(job.id);
      else return false;
      return true;
    };
    const active = jobs.filter((job) => LIVE.includes(job.phase));
    const done = jobs.filter((job) => job.phase === "done");
    const failed = jobs.filter((job) => job.phase === "error" || job.phase === "cancelled");
    const first = active[0] ?? failed[0] ?? done[0];
    return (
      <FocusScope autoFocus onBack={back2} onAction={onAction}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 48, paddingHorizontal: 48, paddingTop: 48, paddingBottom: 36 }}>
            <Text style={{ width: 1356, fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: "#f2f2f3", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 42, letterSpacing: -0.75 }}>
              {t("installs.title")}
              <Text style={{ fontWeight: 400, color: "#8a8a94" }}>{jobs.length ? `  ${summary(t, jobs)}` : ""}</Text>
            </Text>
          </View>
          <View style={{ flex: 1, flexDirection: "row", gap: 48, paddingHorizontal: 48 }}>
            {jobs.length > 0 ? (
              <ScrollView style={{ flex: 1 }}>
                <View style={{ gap: 60, paddingBottom: 60 }}>
                  <Section title="installs.section.active" jobs={active} first={first} onOpen={open} onFocus={(job) => (focused.current = job)} />
                  <Section title="installs.section.failed" jobs={failed} first={first} onOpen={open} onFocus={(job) => (focused.current = job)} />
                  <Section title="installs.section.done" jobs={done} first={first} onOpen={open} onFocus={(job) => (focused.current = job)} />
                </View>
              </ScrollView>
            ) : (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 144 }}>
                <Icon name="download" size={32} color={colors.subtle} />
                <Text style={{ marginTop: 24, fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 600, color: "#f2f2f3", lineHeight: 42 }}>{t("installs.empty")}</Text>
                <Text style={{ marginTop: 6, width: 720, textAlign: "center", fontFamily: "Inter-Regular", fontSize: 24, color: "#a3a3ab", numberOfLines: 3, ellipsizeMode: "tail", lineHeight: 36 }}>
                  {t("installs.emptyDetail")}
                </Text>
                <View style={{ marginTop: 36 }}>
                  <Button2 variant="outline" label={t("downloads.browseGames")} focusKey={EMPTY_KEY} autoFocus onPress={onBack} />
                </View>
              </View>
            )}
            <Panel />
          </View>
          <ButtonHints hints={jobs.length > 0 ? LIST_HINTS : EMPTY_HINTS} />
        </View>
      </FocusScope>
    );
  }

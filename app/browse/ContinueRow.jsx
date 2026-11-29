// 「正在安装」浮层：贴在内容区右上角，和 Toast 长一个样子。
//
// 原来它是一张竖着堆的窄面板（标题行 + 两条任务 + 查看全部），压在内容正中间，
// 边框和留白都和界面其它提示卡对不上。现在改成 Toast 那一套：一行封面 + 标题 +
// 进度条，位置也跟 Toast 对齐（右上角、贴着顶栏下沿），只在真有任务时出现。

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { memo } from 'react';
import { useT } from '../i18n/index.js';
import { useInstalls } from '../nas/queue.js';
import { getGame } from '../state/catalog.js';
import { useNavActions } from '../state/nav.jsx';
import { Cover } from '../ui/Cover.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { ProgressBar } from '../ui/ProgressBar.jsx';
import { ShimmerText } from '../ui/ShimmerText.jsx';
import { colors } from '../ui/colors.js';
import { EASE_OUT } from '../ui/ease.js';
import { logical } from '../ui/scale.js';
import { Text, View, motion, useIsFocused } from '@ps5-react/core';

var LIVE = ["queued", "preparing", "downloading", "installing"];
var CARD = 400;
var PAD = 14;
var ROW_PAD = 6;
var THUMB = { width: 44, height: 59, borderRadius: 6 };
var GAP = 18;
// 进度条内部按 1280 基准做 px() 换算，传渲染宽度进去会被放大，先用 logical() 折回去。
var BAR = CARD - 2 * PAD - 2 * ROW_PAD - THUMB.width - GAP;
var STATE = { fontFamily: "Inter-Regular", fontSize: 19 };
var FACE = "#17171a";

function phaseLabel(t, job) {
  if (job.phase === "queued") return t("install.phase.queued");
  if (job.phase === "preparing") return t("install.phase.preparing");
  if (job.phase === "downloading") return t("install.phase.downloading", { step: job.step, steps: job.totalSteps });
  if (job.phase === "installing") return t("install.phase.installing", { step: job.step, steps: job.totalSteps });
  return t("install.phase.error");
}

function Entry({ job, game, onPress }) {
  const t = useT();
  const focused = useIsFocused();
  const fraction = Math.max(0, Math.min(1, job.fraction || 0));
  const percent = job.totalBytes ? ` ${Math.floor(fraction * 100)}%` : "";
  // 准备和排队阶段没有进度可看，用流光让这一行看起来还在动。
  const busy = job.phase === "preparing" || job.phase === "queued";
  const status = `${phaseLabel(t, job)}${percent}`;
  return (
    <View
      focusKey={`continue:${job.id}`}
      onPress={onPress}
      style={(_state) => [
        { position: "relative", flexDirection: "row", alignItems: "center", gap: GAP, borderRadius: 12, padding: ROW_PAD },
        _state.focused ? { backgroundColor: "#212125" } : null,
      ]}
    >
      <FocusRing />
      <View style={{ ...THUMB, overflow: "hidden", backgroundColor: "#212125" }}>
        <Cover game={game} label={false} style={THUMB} />
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={{ fontFamily: "Inter-Regular", fontSize: 23, fontWeight: 600, color: "#f2f2f3", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 32 }}>
          {job.title}
        </Text>
        <ProgressBar fraction={fraction} width={logical(BAR)} active={job.phase === "downloading" || job.phase === "installing"} />
        {busy ? (
          <ShimmerText textStyle={STATE} background={focused ? "#212125" : FACE}>{status}</ShimmerText>
        ) : (
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 19, color: "#a3a3ab", numberOfLines: 1, ellipsizeMode: "tail" }}>
            {status}
          </Text>
        )}
      </View>
    </View>
  );
}

var ContinueRow = memo(function ContinueRow() {
  const t = useT();
  const jobs = useInstalls();
  const { push, openGame } = useNavActions();
  const entries = jobs
    .filter((job) => LIVE.includes(job.phase))
    .map((job) => ({ job, game: getGame(job.gameId) }))
    .filter((entry) => entry.game);
  if (!entries.length) return null;
  // 队列是串行的，同一时间通常只有一个任务；多出来的折成一行入口，别把卡片撑高。
  const [head, ...rest] = entries;
  return (
    <motion.View
      style={{ position: "absolute", right: 48, top: 24, width: CARD, gap: 2, borderRadius: 18, borderWidth: 2, borderColor: "#2a2a2f", backgroundColor: FACE, padding: PAD }}
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.45, ease: EASE_OUT }}
    >
      <Entry job={head.job} game={head.game} onPress={() => openGame(head.game.id, `continue:${head.job.id}`)} />
      {rest.length ? (
        <View
          focusKey="continue:all"
          onPress={() => push({ name: "downloads" }, "continue:all")}
          style={(_state) => [
            { position: "relative", flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 12, paddingHorizontal: 6, paddingVertical: 9 },
            _state.focused ? { backgroundColor: "#212125" } : null,
          ]}
        >
          <FocusRing />
          <Text style={{ flex: 1, fontFamily: "Inter-Regular", fontSize: 19, color: "#a3a3ab", lineHeight: 27 }}>
            {t("browse.installingMore", { count: rest.length })}
          </Text>
          <Icon name="chevronRight" size={12} color={colors.muted} />
        </View>
      ) : null}
    </motion.View>
  );
});

export { ContinueRow };

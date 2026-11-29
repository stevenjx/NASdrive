// 「正在安装」浮层：固定在内容区右上角，不随页面滚动。
//
// 原来它是一条横滑轨，占掉首页左上角一整块，把「最近浏览」挤到下面。
// 安装状态属于旁支信息，放成右上角的小卡片，主内容区就空出来了。
// 同时最多显示两条：再多就盖住下面的推荐位了。

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { memo } from 'react';
import { useT } from '../i18n/index.js';
import { useInstalls } from '../nas/queue.js';
import { getGame } from '../state/catalog.js';
import { useNavActions } from '../state/nav.jsx';
import { Cover } from '../ui/Cover.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { ProgressBar } from '../ui/ProgressBar.jsx';
import { ShimmerText } from '../ui/ShimmerText.jsx';
import { colors } from '../ui/colors.js';
import { Text, View, useIsFocused } from '@ps5-react/core';

var LIVE = ["queued", "preparing", "downloading", "installing"];
var MAX = 2;
var STATE = { fontFamily: "Inter-Regular", fontSize: 19 };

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
  const busy = job.phase === "preparing" || job.phase === "queued";
  return (
    <View
      focusKey={`continue:${job.id}`}
      onPress={onPress}
      style={(_state) => [
        { position: "relative", flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 12, padding: 8 },
        _state.focused ? { backgroundColor: "#212125" } : null,
      ]}
    >
      <FocusRing />
      <View style={{ width: 40, height: 54, overflow: "hidden", borderRadius: 6, backgroundColor: "#212125" }}>
        <Cover game={game} label={false} style={{ width: 40, height: 54 }} />
      </View>
      <View style={{ flex: 1, gap: 7 }}>
        <Text
          style={[
            { fontFamily: "Inter-Regular", fontSize: 21, color: focused ? "#f2f2f3" : "#f2f2f3d9", numberOfLines: 1, ellipsizeMode: "tail" },
            focused ? { color: "#f2f2f3" } : null,
          ]}
        >
          {job.title}
        </Text>
        <ProgressBar fraction={fraction} width={132} active={job.phase === "downloading" || job.phase === "installing"} />
        {busy ? (
          <ShimmerText textStyle={STATE} text={phaseLabel(t, job)} />
        ) : (
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 19, color: "#8a8a94", numberOfLines: 1, ellipsizeMode: "tail" }}>
            {`${phaseLabel(t, job)}${percent}`}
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
  const shown = entries.slice(0, MAX);
  return (
    <View
      style={{
        position: "absolute",
        right: 48,
        top: 132,
        width: 264,
        gap: 6,
        borderRadius: 18,
        borderWidth: 2,
        borderColor: "#2a2a2f",
        backgroundColor: "#17171af2",
        padding: 14,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, paddingBottom: 4 }}>
        <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, fontWeight: 600, color: "#f2f2f3", letterSpacing: -0.4 }}>
          {t("browse.installing")}
        </Text>
        <Text style={{ fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted }}>{entries.length}</Text>
      </View>
      {shown.map(({ job, game }) => (
        <Entry key={job.id} job={job} game={game} onPress={() => openGame(game.id, `continue:${job.id}`)} />
      ))}
      <View
        focusKey="continue:all"
        onPress={() => push({ name: "downloads" }, "continue:all")}
        style={(_state) => [
          { position: "relative", borderRadius: 12, paddingHorizontal: 8, paddingVertical: 9 },
          _state.focused ? { backgroundColor: "#212125" } : null,
        ]}
      >
        <FocusRing />
        <Text style={{ fontFamily: "Inter-Regular", fontSize: 19, color: "#8a8a94" }}>
          {t("common.seeAll")}
        </Text>
      </View>
    </View>
  );
});

export { ContinueRow };

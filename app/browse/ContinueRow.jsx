// 「正在安装」滑轨：把队列里未完成的游戏放在首页，进度实时刷新。
//
// 与旧的「继续下载」滑轨同位置、同样式，只是数据来自 NAS 安装队列。

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { memo } from 'react';
import { GameRail } from './GameRail.jsx';
import { useT } from '../i18n/index.js';
import { useInstalls } from '../nas/queue.js';
import { getGame } from '../state/catalog.js';
import { useNavActions } from '../state/nav.jsx';
import { GameCard } from '../ui/GameCard.jsx';
import { ProgressBar } from '../ui/ProgressBar.jsx';
import { ShimmerText } from '../ui/ShimmerText.jsx';
import { Text, View, useIsFocused } from '@ps5-react/core';

  var LIVE = ["queued", "preparing", "downloading", "installing"];
  var WIDTH2 = 152;
  var STATE = { fontFamily: "Inter-Regular", fontSize: 21 };
  function phaseLabel(t, job) {
    if (job.phase === "queued") return t("install.phase.queued");
    if (job.phase === "preparing") return t("install.phase.preparing");
    if (job.phase === "downloading") return t("install.phase.downloading", { step: job.step, steps: job.totalSteps });
    if (job.phase === "installing") return t("install.phase.installing", { step: job.step, steps: job.totalSteps });
    return t("install.phase.error");
  }
  function JobCaption({ job }) {
    const t2 = useT();
    const focused = useIsFocused();
    const fraction = Math.max(0, Math.min(1, job.fraction || 0));
    const percent = job.totalBytes ? ` \xB7 ${Math.floor(fraction * 100)}%` : "";
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(Text, { focused, style: [{ marginTop: 18, width: 225, fontFamily: "Inter-Regular", fontSize: 23, color: "#f2f2f3d9", numberOfLines: 1, ellipsizeMode: "tail" }, focused ? { color: "#f2f2f3" } : null], children: job.title }),
      /* @__PURE__ */ (0, jsx)(View, { style: { marginTop: 12 }, children: /* @__PURE__ */ (0, jsx)(ProgressBar, { fraction, width: WIDTH2, active: job.phase === "downloading" || job.phase === "installing" }) }),
      job.phase === "preparing" || job.phase === "queued"
        ? /* @__PURE__ */ (0, jsx)(View, { style: { marginTop: 9, width: 225 }, children: /* @__PURE__ */ (0, jsx)(ShimmerText, { textStyle: STATE, children: phaseLabel(t2, job) }) })
        : /* @__PURE__ */ (0, jsx)(Text, { style: { marginTop: 9, width: 225, fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", numberOfLines: 1, ellipsizeMode: "tail" }, children: `${phaseLabel(t2, job)}${percent}` })
    ] });
  }
  var ContinueRow = (0, memo)(function ContinueRow2() {
    const t2 = useT();
    const jobs = useInstalls();
    const { push, openGame } = useNavActions();
    const entries2 = jobs
      .filter((job) => LIVE.includes(job.phase))
      .map((job) => ({ job, game: getGame(job.gameId) }))
      .filter((entry2) => entry2.game);
    if (!entries2.length) return null;
    return /* @__PURE__ */ (0, jsx)(
      GameRail,
      {
        title: t2("browse.installing"),
        seeAllKey: "continue:all",
        onSeeAll: () => push({ name: "downloads" }, "continue:all"),
        children: entries2.map(({ job, game }, index) => {
          const key = `continue:${job.id}`;
          return /* @__PURE__ */ (0, jsx)(
            GameCard,
            {
              game,
              width: WIDTH2,
              detailed: true,
              focusKey: key,
              rowEnd: index === entries2.length - 1,
              onPress: () => openGame(game.id, key),
              caption: /* @__PURE__ */ (0, jsx)(JobCaption, { job })
            },
            job.id
          );
        })
      }
    );
  });

export { ContinueRow };

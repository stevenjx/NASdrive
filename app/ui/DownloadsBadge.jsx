// 顶栏安装徽标：显示队列里的任务数与总进度。

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useInstalls } from '../nas/queue.js';
import { colors } from './colors.js';
import { Text, View, useIsFocused } from '@ps5-react/core';

  var LIVE = ["queued", "preparing", "downloading", "installing"];
  function DownloadsBadge() {
    const jobs = useInstalls();
    const focused = useIsFocused();
    const live = jobs.filter((job) => LIVE.includes(job.phase));
    if (!live.length) return null;
    const sized = live.filter((job) => job.totalBytes > 0);
    const total = sized.reduce((sum, job) => sum + job.totalBytes, 0);
    const written = sized.reduce((sum, job) => sum + Math.min((Number(job.fraction) || 0) * job.totalBytes, job.totalBytes), 0);
    const percent = total ? Math.floor((written / total) * 100) : null;
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: [{ fontFamily: "Inter-Regular", fontSize: 23 }, { color: focused ? colors.fg : "#f2f2f3a6" }], children: String(live.length) }),
      percent === null ? null : /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", left: 24, right: 24, bottom: 6, height: 5, overflow: "hidden", borderRadius: 14999, backgroundColor: "#ffffff33" }, children: /* @__PURE__ */ (0, jsx)(View, { style: [{ height: "100%", backgroundColor: "#f2f2f3" }, { width: `${percent}%` }] }) })
    ] });
  }

export { DownloadsBadge };

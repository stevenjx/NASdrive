// 详情页右侧属性表。
//
// 标签保持英文（最短，不会被翻译撑破 144px 的列宽），值跟随语言。
// 在线商店时代的"最低固件 / 下载大小"换成了 NAS 的版本与包数量。

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useT } from '../i18n/index.js';
import en from '../i18n/locales/en.json';
import { formatDate3 } from '../state/catalog.js';
import { formatBytes } from '../state/size.js';
import { PlatformBadge } from '../ui/PlatformBadge.jsx';
import { Text, View } from '@ps5-react/core';

  var label = (key) => en[key];
  function GameFacts({ game }) {
    const t2 = useT();
    const platform = /* @__PURE__ */ (0, jsx)(PlatformBadge, { platforms: game.platforms });
    const rows = [
      [label("game.facts.platform"), platform],
      [label("game.facts.titleId"), game.id],
      [label("game.facts.publisher"), game.publisher || "\u2014"],
      [label("game.facts.releaseDate"), formatDate3(game.releaseDate)],
      game.nas?.version ? [t2("nas.server.version"), game.nas.version] : null,
      [t2("nas.packagesLabel"), t2("nas.packages", { count: game.nas?.packageCount ?? 1 })],
      [label("game.facts.installSize"), game.sizeBytes ? formatBytes(game.sizeBytes) : "\u2014"]
    ].filter(Boolean);
    return /* @__PURE__ */ (0, jsxs)(View, { style: { width: 432 }, children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: "#f2f2f3", lineHeight: 42, letterSpacing: -0.75 }, children: t2("game.details") }),
      /* @__PURE__ */ (0, jsx)(View, { style: { marginTop: 24, borderBottomWidth: 2, borderColor: "#2a2a2f" }, children: rows.map(
        ([name, value]) => /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", gap: 24, borderTopWidth: 2, borderColor: "#2a2a2f", paddingVertical: 18 }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", lineHeight: 30 }, children: name }),
          typeof value === "string" ? /* @__PURE__ */ (0, jsx)(Text, { style: { width: 264, fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f2f3", textAlign: "end", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, children: value }) : value
        ] }, name)
      ) })
    ] });
  }

export { GameFacts };

// 三张榜单：评分最高 / 最新入库 / 容量最大。每张取前 15 名随机抽 5 个，再按名次排序。
//
// 数据来自 NAS 清单，因此「最新」= release_date 最新（刮削结果），不是下载时间。

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useMemo } from 'react';
import { prefetchWhenSettled } from '../game/art.js';
import { latin, useLocale, useT } from '../i18n/index.js';
import { NO_FILTERS, formatDate3, sortGames, sortLabel, useCatalogGames, useCatalogVersion } from '../state/catalog.js';
import { formatSize } from '../state/size.js';
import { useNavActions } from '../state/nav.jsx';
import { useShowLibrary } from '../ui/useSections.js';
import { Cover } from '../ui/Cover.jsx';
import { FocusFrame } from '../ui/FocusRing.jsx';
import { SectionHeader } from '../ui/SectionHeader.jsx';
import { lightGame, unlight } from '../ui/lightBar.js';
import { Text, View } from '@ps5-react/core';

  var TOP = 15;
  var CHARTS = ["rating", "newest", "size"];
  var thumb = { width: 66, height: 87, borderRadius: 9 };
  // 每张榜单取前 15 名再随机抽 5 个：同一批游戏每次进首页顺序都不一样。
  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  function Detail({ chart, game }) {
    useT();
    if (chart === "rating") {
      return /* @__PURE__ */ (0, jsxs)(View, { style: { marginTop: 6, flexDirection: "row", alignItems: "center", gap: 9 }, children: [
        /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 3, backgroundColor: "#f2f2f3", paddingHorizontal: 9 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, fontWeight: 700, color: "#000000", lineHeight: 30 }, children: String(game.metacritic ?? "\u2014") }) }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#a3a3ab" }, children: "Metacritic" })
      ] });
    }
    const text = chart === "size" ? formatSize(game.sizeGb ?? 0) : formatDate3(game.releaseDate);
    return /* @__PURE__ */ (0, jsx)(Text, { style: { marginTop: 6, fontFamily: "Inter-Regular", fontSize: 21, color: "#a3a3ab" }, children: text });
  }
  function Row3({ rank, game, chart }) {
    const { rtl } = useLocale();
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(FocusFrame, {}),
      /* @__PURE__ */ (0, jsx)(Text, { style: { width: 18, fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", lineHeight: 30 }, children: String(rank) }),
      /* @__PURE__ */ (0, jsx)(Cover, { game, style: thumb, label: false }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { width: 444, fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f2f3", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, children: latin(rtl, game.title) }),
        /* @__PURE__ */ (0, jsx)(Detail, { chart, game })
      ] })
    ] });
  }
  function TopCharts() {
    useT();
    const version = useCatalogVersion();
    const library = useCatalogGames();
    const { openGame } = useNavActions();
    const show = useShowLibrary();
    const charts = (0, useMemo)(
      () => CHARTS.map((id) => ({ id, games: shuffle(sortGames(library, id).slice(0, TOP)).slice(0, 5) })),
      [library, version]
    );
    if (!library.length) return null;
    // "See all" opens the library on that sort, as the header's section of the same name does.
    const seeAll = (id) => show(NO_FILTERS, id, "catalog:sort", { rating: "top", newest: "new" }[id] ?? "catalog");
    return /* @__PURE__ */ (0, jsx)(View, { scrollAnchor: true, style: { marginBottom: -18, marginTop: -12, flexDirection: "row", gap: 48 }, children: charts.map(
      (chart) => /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1 }, children: [
        /* @__PURE__ */ (0, jsx)(SectionHeader, { title: sortLabel(chart.id), onSeeAll: () => seeAll(chart.id) }),
        chart.games.map((game, index) => {
          const key = `chart:${chart.id}:${game.id}`;
          return /* @__PURE__ */ (0, jsx)(
            View,
            {
              focusKey: key,
              onPress: () => openGame(game.id, key),
              onFocus: () => {
                prefetchWhenSettled(game);
                lightGame(key, game);
              },
              onBlur: () => unlight(key),
              style: (_state) => [{ position: "relative", marginHorizontal: -12, flexDirection: "row", alignItems: "center", gap: 21, borderRadius: 12, padding: 12 }, _state.focused ? { backgroundColor: "#17171a" } : null],
              children: /* @__PURE__ */ (0, jsx)(Row3, { rank: index + 1, game, chart: chart.id })
            },
            game.id
          );
        })
      ] }, chart.id)
    ) });
  }

export { TopCharts };

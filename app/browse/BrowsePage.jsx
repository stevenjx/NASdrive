// Discover 首页：推荐滑轨 + 榜单 + 类型专区 + 完整库网格。
//
// 顶部是一条"本地库"提示，告诉用户这些游戏来自哪台 NAS；
// 「正在安装」不占内容流，固定在右上角。

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { memo, useState } from 'react';
import { Catalog } from './Catalog.jsx';
import { ContinueRow } from './ContinueRow.jsx';
import { FilterDrawer } from './FilterDrawer.jsx';
import { GenreRail } from './GenreRail.jsx';
import { PageHints } from './PageHints.jsx';
import { PopularRail } from './PopularRail.jsx';
import { RecentRow } from './RecentRow.jsx';
import { TopCharts } from './TopCharts.jsx';
import { useT } from '../i18n/index.js';
import { useLibrary } from '../nas/library.js';
import { StoreFreeze } from '../state/store.jsx';
import { useFavoriteAction } from '../ui/GameCard.jsx';
import { Icon } from '../ui/Icon.jsx';
import { Logo } from '../ui/Logo.jsx';
import { colors } from '../ui/colors.js';
import { FocusScope, ScrollView, Text, View } from '@ps5-react/core';

  function Footer() {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { marginHorizontal: -48, marginTop: 120, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 2, borderColor: "#2a2a2f", paddingHorizontal: 48, paddingVertical: 48 }, children: [
      /* @__PURE__ */ (0, jsx)(Logo, { color: colors.muted }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", lineHeight: 30 }, children: t2("browse.footer") })
    ] });
  }
  function ServerNotice() {
    const t2 = useT();
    const { server, games } = useLibrary();
    if (!server) return null;
    const address = `${server.host}:${server.port}`;
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 18, borderRadius: 18, borderWidth: 2, borderColor: "#2a2a2f", backgroundColor: "#17171a", paddingHorizontal: 30, paddingVertical: 18 }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: "hardDrive", size: 18, color: colors.muted }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 3 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#a3a3ab", lineHeight: 30 }, children: t2("browse.localLibrary", { count: games, server: server.name || server.host }) }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "JetBrainsMono-Regular", fontSize: 21, color: "#f2f2f3", lineHeight: 30 }, children: address })
      ] })
    ] });
  }
  function EmptyLibrary() {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { alignItems: "center", paddingVertical: 140, gap: 12 }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: "hardDrive", size: 32, color: colors.subtle }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 600, color: "#f2f2f3", lineHeight: 42 }, children: t2("nas.emptyLibrary.title") }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { width: 820, textAlign: "center", fontFamily: "Inter-Regular", fontSize: 23, color: "#a3a3ab", lineHeight: 34 }, children: t2("nas.emptyLibrary.detail") })
    ] });
  }
  var Sections = (0, memo)(function Sections2({ onOpenFilters }) {
    const onAction = useFavoriteAction();
    const { games } = useLibrary();
    return /* @__PURE__ */ (0, jsx)(FocusScope, { trap: true, onAction, children: /* @__PURE__ */ (0, jsxs)(View, { style: { position: "relative", flex: 1 }, children: [
      /* @__PURE__ */ (0, jsxs)(ScrollView, { style: { flex: 1, gap: 60, paddingHorizontal: 48 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { scrollAnchor: true, style: { gap: 24, paddingTop: 36 }, children: [
          /* @__PURE__ */ (0, jsx)(ServerNotice, {}),
          games > 0 ? null : /* @__PURE__ */ (0, jsx)(EmptyLibrary, {})
        ] }),
        games > 0 ? /* @__PURE__ */ (0, jsx)(PopularRail, {}) : null,
        games > 0 ? /* @__PURE__ */ (0, jsx)(RecentRow, {}) : null,
        games > 0 ? /* @__PURE__ */ (0, jsx)(GenreRail, {}) : null,
        games > 0 ? /* @__PURE__ */ (0, jsx)(TopCharts, {}) : null,
        games > 0 ? /* @__PURE__ */ (0, jsx)(Catalog, { onOpenFilters }) : null,
        /* @__PURE__ */ (0, jsx)(Footer, {})
      ] }),
      games > 0 ? /* @__PURE__ */ (0, jsx)(ContinueRow, {}) : null
    ] }) });
  });
  var BrowsePage = (0, memo)(function BrowsePage2() {
    const [open, setOpen] = (0, useState)(false);
    const [frozen, setFrozen] = (0, useState)(false);
    const [drawer] = (0, useState)(() => ({
      open: () => {
        setOpen(true);
        setFrozen(true);
      },
      close: () => setOpen(false),
      closed: () => setFrozen(false)
    }));
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(StoreFreeze, { frozen, children: /* @__PURE__ */ (0, jsx)(Sections, { onOpenFilters: drawer.open }) }),
      /* @__PURE__ */ (0, jsx)(FilterDrawer, { open, onClose: drawer.close, onClosed: drawer.closed }),
      /* @__PURE__ */ (0, jsx)(PageHints, {})
    ] });
  });

export { BrowsePage };

// 游戏详情页：Hero + 媒体画廊 + 简介 + 属性 + 相关推荐。
//
// 与旧商店一致；"来源选择 / 浏览器验证 / 版本切换"这些在线商店特有的弹窗已移除，
// 安装入口统一交给 InstallButton（NAS 直装）。

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useRef, useState } from 'react';
import { About } from './About.jsx';
import { GameFacts } from './GameFacts.jsx';
import { GameHero } from './GameHero.jsx';
import { InstallToast, TOAST_MS } from './InstallToast.jsx';
import { MediaGallery } from './MediaGallery.jsx';
import { ShotViewer } from './ShotViewer.jsx';
import { useT } from '../i18n/index.js';
import { featureLabel, relatedGames } from '../state/catalog.js';
import { useNavActions } from '../state/nav.jsx';
import { useGameDetail } from '../nas/detail.js';
import { useInstalls } from '../nas/queue.js';
import { GameCard, useFavoriteAction } from '../ui/GameCard.jsx';
import { SectionHeader } from '../ui/SectionHeader.jsx';
import { lightGame, unlight } from '../ui/lightBar.js';
import { playNotify } from '../ui/sounds.js';
import { AnimatePresence, FocusScope, ScrollView, Text, View } from '@ps5-react/core';

  var CARD_WIDTH2 = 189;
  function Features({ features: features2 }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: "#f2f2f3", lineHeight: 42, letterSpacing: -0.75 }, children: t2("game.features") }),
      /* @__PURE__ */ (0, jsx)(View, { style: { marginTop: 24, flexDirection: "row", flexWrap: "wrap", gap: 12 }, children: features2.map(
        (feature) => /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 9, backgroundColor: "#212125", paddingHorizontal: 18, paddingVertical: 9 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f2f3e6", lineHeight: 30 }, children: featureLabel(feature) }) }, feature)
      ) })
    ] });
  }
  function Related({ games: games2, onOpenGame }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { scrollAnchor: true, style: { marginTop: 120 }, children: [
      /* @__PURE__ */ (0, jsx)(SectionHeader, { title: t2("game.moreLikeThis") }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", columnGap: 24 }, children: games2.map(
        (other) => /* @__PURE__ */ (0, jsx)(GameCard, { game: other, width: CARD_WIDTH2, onPress: () => onOpenGame(other) }, other.id)
      ) })
    ] });
  }
  function GameScreen({ game, download, onBack, onOpenGame }) {
    const [toast, setToast] = useState(null);
    const [viewing, setViewing] = useState(null);
    const { focusLater } = useNavActions();
    const jobs = useInstalls();
    // 清单只带首段简介；打开详情页时再取完整段落、截图与包清单。
    const detail = useGameDetail(game);
    const shown = detail ?? game;
    const related = shown ? relatedGames(shown) : [];
    const about = shown ? shown.about.filter((text) => text.trim()) : [];
    useEffect(() => {
      if (!game) return void 0;
      const key = `page:${game.id}`;
      lightGame(key, game);
      return () => unlight(key);
    }, [game?.id]);
    useEffect(() => {
      if (!toast) return void 0;
      playNotify();
      const timer = setTimeout(() => setToast(null), TOAST_MS);
      return () => clearTimeout(timer);
    }, [toast]);
    // 队列里出现这款游戏的新任务 → 弹一次"已加入安装"。
    // 打开一个装过的游戏时队列里本来就有历史记录，所以只对"增加"作出反应。
    const mine = game ? jobs.filter((job) => job.gameId === game.id).length : 0;
    const seen = useRef(mine);
    const finished = game ? jobs.filter((job) => job.gameId === game.id && job.phase === "done").length : 0;
    const seenDone = useRef(finished);
    useEffect(() => {
      if (mine > seen.current) setToast("started");
      seen.current = mine;
    }, [mine]);
    useEffect(() => {
      if (finished > seenDone.current) setToast("complete");
      seenDone.current = finished;
    }, [finished]);
    const onAction = useFavoriteAction(shown);
    const back2 = () => {
      onBack();
      return true;
    };
    if (!game) {
      return /* @__PURE__ */ (0, jsx)(FocusScope, { trap: true, autoFocus: true, onBack: back2, children: /* @__PURE__ */ (0, jsx)(View, { style: { flex: 1 } }) });
    }
    return /* @__PURE__ */ (0, jsx)(FocusScope, { trap: true, autoFocus: true, onBack: back2, onAction, children: /* @__PURE__ */ (0, jsxs)(View, { style: { position: "relative", flex: 1 }, children: [
      /* @__PURE__ */ (0, jsxs)(ScrollView, { style: { flex: 1 }, children: [
        /* @__PURE__ */ (0, jsx)(GameHero, { game: shown, download, onBack }),
        /* @__PURE__ */ (0, jsxs)(View, { style: { paddingHorizontal: 48, paddingTop: 60, paddingBottom: 96 }, children: [
          /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 84 }, children: [
            /* @__PURE__ */ (0, jsxs)(View, { style: { width: 1308, gap: 84 }, children: [
              shown.shots.length > 0 ? /* @__PURE__ */ (0, jsx)(MediaGallery, { shots: shown.shots, nextDown: about.length > 0 ? "game:about" : void 0, onOpen: setViewing }) : null,
              about.length > 0 ? /* @__PURE__ */ (0, jsx)(About, { paragraphs: about }) : null,
              shown.features.length > 0 ? /* @__PURE__ */ (0, jsx)(Features, { features: shown.features }) : null
            ] }),
            /* @__PURE__ */ (0, jsx)(GameFacts, { game: shown })
          ] }),
          related.length > 0 ? /* @__PURE__ */ (0, jsx)(Related, { games: related, onOpenGame }) : null
        ] })
      ] }),
      viewing === null ? null : /* @__PURE__ */ (0, jsx)(ShotViewer, { shots: shown.shots, start: viewing, onClose: (index) => {
        setViewing(null);
        focusLater(`game:shot:${index}`);
      } }),
      /* @__PURE__ */ (0, jsx)(AnimatePresence, { children: toast ? /* @__PURE__ */ (0, jsx)(InstallToast, { game, started: toast === "started" }, toast) : null })
    ] }) });
  }

export { GameScreen };

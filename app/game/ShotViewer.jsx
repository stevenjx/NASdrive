// ../pub-game-store/native/game/ShotViewer.jsx
// reconstructed from the esbuild bundle in eboot.bin
// MODIFIED: an image that fails to load says so instead of leaving black, and a long strip
// shrinks its thumbnails rather than running off the screen.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useState } from 'react';
import { THUMB, VIEW } from './art.js';
import { useT } from '../i18n/index.js';
import { useImmersive } from '../state/nav.jsx';
import { ButtonHints } from '../ui/ButtonHints.jsx';
import { FocusFrame } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { FocusScope, Image, Text, View, useFocus } from '@ps5-react/core';

  var HINTS5 = [{ button: "l1r1", label: "hints.previousNext" }, { button: "circle", label: "hints.close" }];
  var stripKey = (i) => `shot-view:${i}`;
  // The strip shares the row with the counter and must stay inside 1920: eight thumbnails fit at
  // full size, more shrink evenly instead of the last ones leaving the screen.
  var STRIP_BUDGET = 1710;
  function stripSize(count) {
    const width = Math.min(THUMB.width, Math.floor((STRIP_BUDGET - (count - 1) * 12) / count));
    return { width, height: Math.round(width * 9 / 16) };
  }
  // A shot that never arrives leaves the screen black; this says which of the two it is.
  function Waiting({ failed, small }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", gap: small ? 0 : 12 }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: failed ? "alert" : "file", size: small ? 18 : 32, color: "#3f3f47" }),
      small ? null : /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#5a5a63", lineHeight: 30 }, children: failed ? t2("game.shotUnavailable") : t2("game.shotLoading") })
    ] });
  }
  function Thumb({ shot, size }) {
    const [failed, setFailed] = (0, useState)(false);
    return /* @__PURE__ */ (0, jsxs)(View, { style: [{ position: "relative", borderRadius: 9, backgroundColor: "#212125", overflow: "hidden" }, size], children: [
      failed ? /* @__PURE__ */ (0, jsx)(Waiting, { failed: true, small: true }) : null,
      /* @__PURE__ */ (0, jsx)(Image, { source: { uri: shot.thumb }, style: [{ borderRadius: 9 }, size], resizeMode: "cover", onError: () => setFailed(true) })
    ] });
  }
  function ShotViewer({ shots, start, onClose }) {
    const t2 = useT();
    const [index, setIndex] = (0, useState)(start);
    const [state, setState] = (0, useState)("loading");
    const { focus: focus2 } = useFocus();
    const step = (delta) => focus2(stripKey((index + delta + shots.length) % shots.length));
    const thumb = stripSize(shots.length);
    useImmersive(true);
    (0, useEffect)(() => {
      for (const delta of [-1, 1]) Image.prefetch(shots[(index + delta + shots.length) % shots.length].url, VIEW).catch(() => {
      });
    }, [index]);
    (0, useEffect)(() => setState("loading"), [index]);
    const onAction = (action) => {
      if (action === "l1") step(-1);
      else if (action === "r1") step(1);
      else
        return false;
      return true;
    };
    return /* @__PURE__ */ (0, jsx)(FocusScope, { trap: true, autoFocus: true, onBack: () => {
      onClose(index);
      return true;
    }, onAction, children: /* @__PURE__ */ (0, jsxs)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "#000000" }, children: [
      state === "ready" ? null : /* @__PURE__ */ (0, jsx)(Waiting, { failed: state === "failed" }),
      /* @__PURE__ */ (0, jsx)(Image, { source: { uri: shots[index].url }, style: VIEW, resizeMode: "contain", onLoad: () => setState("ready"), onError: () => setState("failed") }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", left: 0, right: 0, bottom: 0, height: 288, backgroundGradient: { type: "linear", to: "top", stops: [{ color: "#000000", offset: 0 }, { color: "#00000000", offset: 1 }] } } }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { position: "absolute", left: 0, right: 0, bottom: 0 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { marginRight: 18, width: 96, textAlign: "end", fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f2f3", lineHeight: 30 }, children: t2("game.shotPosition", { index: index + 1, total: shots.length }) }),
          shots.map(
            (shot, i) => /* @__PURE__ */ (0, jsxs)(
              View,
              {
                focusKey: stripKey(i),
                autoFocus: i === start,
                onFocus: () => setIndex(i),
                onPress: () => onClose(i),
                style: { position: "relative", width: thumb.width, height: thumb.height },
                children: [
                  /* @__PURE__ */ (0, jsx)(Thumb, { shot, size: thumb }),
                  /* @__PURE__ */ (0, jsx)(FocusFrame, {})
                ]
              },
              shot.url
            )
          )
        ] }),
        /* @__PURE__ */ (0, jsx)(View, { style: { marginTop: 24 }, children: /* @__PURE__ */ (0, jsx)(ButtonHints, { hints: HINTS5 }) })
      ] })
    ] }) });
  }

export { ShotViewer };

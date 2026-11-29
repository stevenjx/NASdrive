// ../pub-game-store/native/ui/Logo.jsx
// MODIFIED: the mark is the NASdrive bay stack, not the upstream download glyph.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { Circle, Rect, Svg, Text, View } from '@ps5-react/core';
import { colors } from './colors.js';
import { px } from './scale.js';

  // Three bays on a 32-unit grid. Below roughly 40px a status lamp is only a
  // couple of pixels wide and reads as dirt on the outline, so `lamps` is
  // opt-in: the header mark drops them, the splash and the app icon keep them.
  var BAY_X = 5.8;
  var BAY_W = 20.4;
  var LAMP_X = 23;
  var BAYS = [5, 13.4, 21.8];
  var LAMPS = [7.6, 16, 24.4];
  var BAY_H = 5.2;
  var LAMP_R = 1.25;

  function Mark({ size = 28, color = colors.fg, accent = colors.info, lamps = false, reveal = 3 }) {
    return /* @__PURE__ */ (0, jsxs)(Svg, { width: px(size), height: px(size), viewBox: "0 0 32 32", children: [
      BAYS.slice(0, reveal).map((y) => /* @__PURE__ */ (0, jsx)(Rect, { x: BAY_X, y, width: BAY_W, height: BAY_H, rx: 2.1, fill: "none", stroke: color, strokeWidth: 2.2 }, `bay-${y}`)),
      lamps && LAMPS.map((cy) => /* @__PURE__ */ (0, jsx)(Circle, { cx: LAMP_X, cy, r: LAMP_R, fill: accent }, `lamp-${cy}`))
    ] });
  }

  function Logo({ color = colors.fg, accent = colors.info, lamps = false, size = 28 }) {
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
      /* @__PURE__ */ (0, jsx)(Mark, { color, accent, lamps, size }),
      /* @__PURE__ */ (0, jsx)(Text, { style: [{ fontFamily: "Inter-Regular", fontSize: 29, fontWeight: 600, letterSpacing: -0.85 }, { color }], children: "NASdrive" })
    ] });
  }

export { Logo, Mark };

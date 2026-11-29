// ../pub-game-store/native/ui/Splash.jsx
// MODIFIED: the intro builds the bay stack instead of swinging the upstream needle.

import { jsx } from 'react/jsx-runtime';
import { useEffect, useState } from 'react';
import { motion } from '@ps5-react/core';
import { Mark } from './Logo.jsx';
import { px } from './scale.js';

  var SIZE3 = 200 / 1.5;
  // Bays land one after another, then the lamps come on and the whole thing
  // holds for a beat before fading. Under a second end to end: a boot screen
  // that overstays is worse than one nobody notices.
  var STEP_MS = 150;
  var HOLD_MS = 650;

  // `onDone` reports the end of the intro so the store can mount behind it:
  // nothing of the store is rendered or loaded while the stack builds.
  function Splash({ onDone }) {
    const [reveal, setReveal] = (0, useState)(1);
    const [leaving, setLeaving] = (0, useState)(false);
    const [done, setDone] = (0, useState)(false);

    (0, useEffect)(() => {
      if (reveal >= 3) return void 0;
      const id = setTimeout(() => setReveal((n) => n + 1), STEP_MS);
      return () => clearTimeout(id);
    }, [reveal]);

    (0, useEffect)(() => {
      if (reveal < 3) return void 0;
      const id = setTimeout(() => setLeaving(true), HOLD_MS);
      return () => clearTimeout(id);
    }, [reveal]);

    if (done) return null;

    return /* @__PURE__ */ (0, jsx)(
      motion.View,
      {
        style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "#000000" },
        initial: false,
        animate: { opacity: leaving ? 0 : 1 },
        transition: { duration: 0.35, ease: "easeIn", delay: 0.1 },
        onAnimationComplete: () => {
          if (!leaving) return;
          setDone(true);
          if (onDone) onDone();
        },
        children: /* @__PURE__ */ (0, jsx)(
          motion.View,
          {
            style: { width: px(SIZE3), height: px(SIZE3) },
            initial: false,
            animate: { scale: leaving ? 0.9 : 1 },
            transition: { duration: 0.45, ease: "easeIn" },
            children: /* @__PURE__ */ (0, jsx)(Mark, { size: SIZE3, lamps: reveal >= 3, reveal })
          }
        )
      }
    );
  }

export { Splash };

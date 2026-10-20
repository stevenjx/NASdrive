// 单款详情：清单只带卡片所需字段，完整简介、截图与包清单在打开详情页时再取。
//
// 介绍先看随应用打包的 app/data/pages/{TitleID}.json（支持港/欧/美跨区标题匹配），
// 同时向 ps5-manager 取一次详情：NAS 上的 config/overdrive_games 可能比应用内置的更新，
// 两边按「谁的段落 / 截图更多」取更全的一方。本地页面是同步读取，
// 详情页首帧就有完整简介，不会先空一块再跳出来。

import { useEffect, useState } from "react";
import { useCatalogVersion } from "../state/catalog.js";
import { game as fetchGame } from "./api.js";
import { toGame } from "./model.js";
import { applyPage, clearPageCache, pageFor } from "./pages.js";

var cache = new Map();
var cacheVersion = -1;

/** 取更完整的一份：数量相同则保留靠前的（本地页面 → 清单 → NAS）。 */
function richer(first, second) {
  const a = first || [];
  const b = second || [];
  return b.length > a.length ? b : a;
}

function merge(base, detail, page) {
  if (!detail) return base;
  return {
    ...base,
    ...detail,
    // 清单里的封面/图标是稳定的；详情缺字段时不要用空值覆盖。
    art: {
      ...base.art,
      ...detail.art,
      cover: detail.art.cover || base.art.cover,
      hero: detail.art.hero || base.art.hero,
      logo: detail.art.logo || base.art.logo,
    },
    nas: { ...base.nas, ...detail.nas, server: base.nas.server },
    // 段落取更全的一份：NAS 与本地页面同源，但版本可能不同。
    about: richer(richer(page?.about, base.about), detail.about),
    // 截图优先用 NAS 的：它们是 /api/overdrive/art 代理地址，素材已经缓存在 NAS 上，
    // 主机不需要访问外网；本地页面里的原始 CDN 地址只作兜底。
    shots: detail.shots.length ? detail.shots : richer(page?.shots, base.shots),
    summary: page?.summary || base.summary || detail.summary || "",
    genres: detail.genres.length ? detail.genres : base.genres,
  };
}

/** 打开详情时的即时内容：本地页面 + 清单条目。 */
function local(game) {
  if (!game) return null;
  const page = pageFor(game);
  return page ? { game: applyPage(game, page), page } : null;
}

export function useGameDetail(game) {
  const version = useCatalogVersion();
  const [detail, setDetail] = useState(() => local(game)?.game ?? null);

  useEffect(() => {
    // 库刷新后（重新刮削 / 新增文件）丢弃旧缓存。
    if (version !== cacheVersion) {
      cache = new Map();
      clearPageCache();
      cacheVersion = version;
    }
    if (!game?.id) {
      setDetail(null);
      return void 0;
    }

    const cached = cache.get(game.id);
    if (cached) {
      setDetail(cached);
      return void 0;
    }

    const immediate = local(game);
    const base = immediate?.game ?? game;
    if (immediate) setDetail(immediate.game);

    // 本地页面可能比 NAS 旧（用户更新过 overdrive_games），所以即使本地已经完整，
    // 仍然向 NAS 取一次：两边取更全的一份，本地内容先显示不会闪空。
    if (!game.nas?.server) return void 0;

    let live = true;
    fetchGame(game.nas.server, game.id)
      .then((payload) => {
        if (!payload?.game) return;
        const full = merge(base, toGame(payload.game, game.nas.server), immediate?.page ?? null);
        cache.set(game.id, full);
        if (live) setDetail(full);
      })
      .catch((error) => {
        console.log(`[nas] detail ${game.id}: ${error.message}`);
      });
    return () => {
      live = false;
    };
  }, [game?.id, version]);

  return detail;
}

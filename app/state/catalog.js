// 本地商店目录：NAS manifest 的内存视图。
//
// 原来的静态 catalog（1800+ 条在线商品）已移除。现在这个模块只做三件事：
//   1. setLibrary() 接收 NAS 清单，建立索引、类型与筛选面
//   2. 向所有界面提供与旧 catalog 同名的查询函数（排序 / 筛选 / 相关推荐）
//   3. 用 version 计数通知 React 重新渲染（清单是异步到达的）
//
// 保持导出名不变，是为了让 Spotlight / 滑轨 / 网格 / 详情页一行不改地复用。

import { formatDate2, formatNumber2, t } from '../i18n/core.js';
import { Image } from '@ps5-react/core';
import { useEffect, useState } from 'react';

  var games = [];
  var byId = /* @__PURE__ */ new Map();
  var genres = [];
  var version = 0;
  var listeners = /* @__PURE__ */ new Set();
  var SYNONYMS = {
    "Role Playing Game (RPG)": "RPG",
    "Role Playing Games": "RPG",
    "Role-playing": "RPG",
    Simulator: "Simulation",
    "Driving/Racing": "Racing"
  };
  var FACET_KEYS = ["platform", "genre", "content", "release", "size"];
  var NO_FILTERS = { ...Object.fromEntries(FACET_KEYS.map((key) => [key, []])), wishlist: false };
  var FACETS = [];
  var SORTS = [
    { id: "newest", compare: (a, b) => String(b.releaseDate || "").localeCompare(String(a.releaseDate || "")) },
    { id: "rating", compare: (a, b) => (b.metacritic ?? 0) - (a.metacritic ?? 0) },
    { id: "size", compare: (a, b) => (b.sizeGb ?? 0) - (a.sizeGb ?? 0) },
    { id: "title", compare: (a, b) => a.title.localeCompare(b.title) }
  ];
  var SIZES = [
    { value: "small", label: "filters.size.small", test: (gb) => gb < 10 },
    { value: "medium", label: "filters.size.medium", test: (gb) => gb >= 10 && gb <= 50 },
    { value: "large", label: "filters.size.large", test: (gb) => gb > 50 }
  ];
  var RELEASES = [
    { value: "recent", label: "filters.release.recent", test: (year) => year >= 2024 },
    { value: "current", label: "filters.release.current", test: (year) => year >= 2020 && year <= 2023 },
    { value: "older", label: "filters.release.older", test: (year) => year < 2020 }
  ];
  var CONTENT = [
    { value: "patch", label: "filters.content.patch", test: (game) => game.nas.hasPatch },
    { value: "dlc", label: "filters.content.dlc", test: (game) => game.nas.hasDlc }
  ];
  var named = (values, namespace) => values.map((value) => ({ value, label: `${namespace}.${slug(value)}`, name: value }));
  function slug(value) {
    const words = String(value).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return words.map((word, i) => i ? word[0].toUpperCase() + word.slice(1) : word).join("");
  }
  var byGames = (values, has) => {
    const counts = new Map(values.map((value) => [value, games.filter((game) => has(game, value)).length]));
    return [...values].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b));
  };

  /** 重新计算类型列表与筛选面（原地修改，保持导入方的引用有效）。 */
  function rebuildFacets() {
    genres.splice(0, genres.length, ...[...new Set(games.flatMap((game) => game.genres))].sort());
    FACETS.splice(0, FACETS.length,
      {
        key: "platform",
        any: true,
        options: [{ value: "ps5", name: "PS5" }, { value: "ps4", name: "PS4" }],
        has: (game, value) => game.platform === value
      },
      {
        key: "genre",
        options: named(byGames(genres, (game, genre) => game.genres.includes(genre)), "genre"),
        has: (game, value) => game.genres.includes(value)
      },
      {
        key: "content",
        any: true,
        options: CONTENT.map((item) => ({ value: item.value, label: item.label })),
        has: (game, value) => CONTENT.find((item) => item.value === value).test(game)
      },
      {
        key: "release",
        any: true,
        options: RELEASES,
        has: (game, value) => game.year != null && RELEASES.find((release) => release.value === value).test(game.year)
      },
      {
        key: "size",
        any: true,
        options: SIZES,
        has: (game, value) => game.sizeGb != null && SIZES.find((size) => size.value === value).test(game.sizeGb)
      }
    );
  }

  /** 用 NAS 清单替换当前库；空数组表示 NAS 上没有 PS5/PS4 游戏。 */
  function setLibrary(list) {
    games = Array.isArray(list) ? list : [];
    byId = new Map(games.map((game) => [game.id, game]));
    rebuildFacets();
    version += 1;
    for (const listener of listeners) {
      try {
        listener(version);
      } catch (error) {
        console.error(`[catalog] listener failed: ${error.message}`);
      }
    }
  }

  function subscribeCatalog(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** 库版本：清单刷新后 +1，组件据此重算派生的列表。 */
  function useCatalogVersion() {
    const [current, setCurrent] = useState(version);
    (0, useEffect)(() => subscribeCatalog(setCurrent), []);
    return current;
  }

  /** 当前库的只读视图（随版本变化重新渲染）。 */
  function useCatalogGames() {
    useCatalogVersion();
    return games;
  }

  var getGame = (id) => byId.get(id) ?? null;
  // 收藏、最近浏览都按 id 记；NAS 的 id 就是 TitleID，不存在"换版本"的映射。
  var listedId = (id) => id;
  function editionsOf(game) {
    return game ? [game] : [];
  }
  var sortLabel = (id) => t(`sort.${id}`);
  var sortGames = (list, id) => {
    const sort = SORTS.find((item) => item.id === id) ?? SORTS[0];
    return [...list].sort(sort.compare);
  };
  function warmCovers() {
    Image.warm(sortGames(games, "rating").slice(0, 80).filter((game) => game.art.cover).map((game) => game.art.cover));
  }
  var facetTitle = (key) => t(`filters.facet.${key}`);
  function optionLabel(option) {
    if (!option.label) return option.name;
    const text = t(option.label);
    return text === option.label ? option.name : text;
  }
  var facetLabel = (key, value) => {
    const facet = FACETS.find((item) => item.key === key);
    const option = facet?.options.find((candidate) => candidate.value === value);
    return option ? optionLabel(option) : value;
  };
  var genreLabel = (genre) => optionLabel({ label: `genre.${slug(genre)}`, name: genre });
  var featureLabel = (feature) => optionLabel({ label: `feature.${slug(feature)}`, name: feature });
  var activeCount = (filters) => FACET_KEYS.reduce((sum, key) => sum + (filters[key]?.length ?? 0), Number(filters.wishlist));
  var toggleValue = (list, value) => list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  var passes = (game, facet, picked) => !picked.length || (facet.any ? picked.some((value) => facet.has(game, value)) : picked.every((value) => facet.has(game, value)));
  function matching({ filters, query, wishlist }, skip) {
    const q = String(query || "").trim().toLowerCase();
    return games.filter((game) => (!q || `${game.title} ${game.developer} ${game.publisher} ${game.id}`.toLowerCase().includes(q)) && FACETS.every((facet) => facet === skip || passes(game, facet, filters[facet.key] ?? [])) && (!filters.wishlist || wishlist.includes(game.id)));
  }
  var filterGames = (state) => matching(state);
  function facetCounts(state, facet) {
    const pool = matching(state, facet.any ? facet : void 0);
    return Object.fromEntries(facet.options.map(({ value }) => [value, pool.filter((game) => facet.has(game, value)).length]));
  }
  var summaryOf = (game) => game.about.find((text) => text.length > 80 && text !== text.toUpperCase()) ?? game.about[0] ?? "";
  function relatedGames(game, limit = 6) {
    const shared = (other) => other.genres.filter((genre) => game.genres.includes(genre)).length;
    const sameGenre = games.filter((other) => other.id !== game.id && shared(other) > 0).sort((a, b) => shared(b) - shared(a) || (b.metacritic ?? 0) - (a.metacritic ?? 0));
    if (sameGenre.length >= limit) return sameGenre.slice(0, limit);
    const rest = games.filter((other) => other.id !== game.id && !sameGenre.includes(other));
    return [...sameGenre, ...rest].slice(0, limit);
  }
  var formatDate3 = (iso) => iso ? formatDate2(iso) : "\u2014";
  function formatCount(n) {
    const short = (value) => formatNumber2(value, { maximumFractionDigits: 1 });
    if (n >= 1e6) return t("units.millions", { n: short(n / 1e6) });
    if (n >= 1e3) return t("units.thousands", { n: short(n / 1e3) });
    return formatNumber2(n);
  }

export { FACETS, NO_FILTERS, SORTS, activeCount, editionsOf, facetCounts, facetLabel, facetTitle, featureLabel, filterGames, formatCount, formatDate3, games, genreLabel, genres, getGame, listedId, optionLabel, relatedGames, setLibrary, sortGames, sortLabel, summaryOf, toggleValue, useCatalogGames, useCatalogVersion, warmCovers };

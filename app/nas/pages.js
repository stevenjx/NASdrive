// 离线游戏介绍（app/data/pages/*.json）的本地索引与跨区匹配。
//
// 本 fork 只展示 NAS 上的游戏，但游戏介绍仍来自随应用打包的 NASdrive 数据。
// 这些 JSON 以 TitleID 命名，而同一款游戏在不同区（港/欧/美）的 TitleID 并不相同：
//   《刺客信条：影》港版 PPSA26397、欧美版 PPSA20397。
// 因此先按 TitleID 直接命中，未命中时再按「规范化标题 + 平台」回退，
// 这样 NAS 上是哪个区的版本都能拿到同一份介绍。
//
// index.json 由各页面的 TitleID 与标题/平台生成（见 scripts/build-pages-index.py），
// 运行时只读一次；页面 JSON 按需读取并缓存。

import { useEffect, useState } from "react";
import { FileSystem } from "@ps5-react/core";

var DIR = "data/pages";
var INDEX = `${DIR}/index.json`;
var KEEP = 80;

var index = null;
var pages = new Map();

var EDITION = /(?:\b(?:deluxe|ultimate|gold|standard|premium|digital|complete|definitive|enhanced|remastered|special|collector'?s|launch|day one|game of the year|goty)\b|豪华|终极|黄金|标准|数字|完全|决定|重制|特别|收藏|首发|年度).*$/i;

/** 标题归一化：大小写、变音符号、商标符号、撇号与标点都不参与比较。 */
export function normalizeTitle(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[™®©]/g, " ")
    // 文件名里常见的区域标签与序列号不参与比较。
    .replace(/\[[a-z]{4}\d{5}\]/g, " ")
    .replace(/\((?:usa|europe|japan|asia|world|hong kong|korea|china|global)\)/g, " ")
    .replace(/[’'`´]/g, "")
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 去掉版本后缀后的"核心标题"，只在唯一命中时使用。 */
function coreTitle(title) {
  const core = title.replace(EDITION, "").trim();
  return core && core !== title ? core : "";
}

function platformOf(entry) {
  const value = String(entry?.platform || "").toLowerCase();
  if (value === "ps5" || value === "ps4") return value;
  const id = String(entry?.id || "");
  return id.startsWith("PPSA") ? "ps5" : "ps4";
}

/** 由 index.json 的条目建立三张表：TitleID、标题+平台、核心标题+平台。 */
export function buildIndex(entries) {
  const byId = new Map();
  const exact = new Map();
  const core = new Map();
  const any = new Map();

  for (const entry of Array.isArray(entries) ? entries : []) {
    const id = String(entry?.id || "").toUpperCase();
    if (!id) continue;
    byId.set(id, id);

    const title = normalizeTitle(entry.title);
    if (!title) continue;
    const platform = platformOf(entry);

    const key = `${title}|${platform}`;
    if (!exact.has(key)) exact.set(key, id);

    if (!any.has(title)) any.set(title, id);
    else if (any.get(title) !== id) any.set(title, ""); // 同名多版本：不做无平台回退

    // 核心标题表同时收录"原名"和"去掉版本后缀"的写法：
    // 前者优先（同名的区域版本任取其一即可，介绍内容一致），
    // 这样 "Red Dead Redemption 2 Ultimate Edition" 能落到 "Red Dead Redemption 2"。
    const short = coreTitle(title) || title;
    const shortKey = `${short}|${platform}`;
    const current = core.get(shortKey);
    if (!current) core.set(shortKey, { id, base: short === title });
    else if (short === title && !current.base) core.set(shortKey, { id, base: true });
  }
  return { byId, exact, core, any };
}

function ensureIndex() {
  if (index) return index;
  try {
    const raw = FileSystem.readFile(`${FileSystem.appDir}/${INDEX}`);
    const parsed = JSON.parse(raw);
    index = buildIndex(parsed?.pages);
  } catch (error) {
    // 没有索引（旧构建）时直接按 TitleID 尝试，跨区匹配自然失效。
    console.log(`[pages] index unavailable: ${error.message}`);
    index = buildIndex([]);
  }
  return index;
}

/**
 * 找到某个 NAS 游戏对应的介绍文件 ID。
 *
 * 顺序：TitleID → 标题+平台 → 核心标题+平台（唯一）→ 任意平台同名（唯一）。
 * game.nas.originalTitle 是 NAS 上的原始文件名标题，中文展示名匹配不到英文数据时靠它。
 */
export function matchPage(game, idx = ensureIndex()) {
  if (!game) return null;
  const id = String(game.id || "").toUpperCase();
  if (idx.byId.has(id)) return idx.byId.get(id);

  const platform = game.platform === "ps4" ? "ps4" : "ps5";
  const titles = [game.title, game.nas?.originalTitle, game.nas?.title].filter(Boolean);
  for (const raw of titles) {
    const title = normalizeTitle(raw);
    if (!title) continue;
    const hit = idx.exact.get(`${title}|${platform}`);
    if (hit) return hit;
    const short = coreTitle(title) || title;
    const shortHit = idx.core.get(`${short}|${platform}`);
    if (shortHit?.id) return shortHit.id;
    const any = idx.any.get(title);
    if (any) return any;
  }
  // 索引里没有（旧构建 / 新加入的页面）时仍按 TitleID 试一次：
  // readPage 找不到文件只会返回 null，代价很低，但能兜住索引漏项。
  return id || null;
}

/** 读取一份页面 JSON；文件不存在或内容为空时返回 null（大多数游戏没有介绍）。 */
export function readPage(id) {
  if (!id) return null;
  if (pages.has(id)) return pages.get(id);

  let page = null;
  try {
    const raw = FileSystem.readFile(`${FileSystem.appDir}/${DIR}/${id}.json`);
    const parsed = JSON.parse(raw);
    const about = Array.isArray(parsed.about) ? parsed.about.filter((text) => typeof text === "string" && text.trim()) : [];
    const shots = Array.isArray(parsed.shots)
      ? parsed.shots
          .filter((shot) => shot && shot.url)
          .map((shot, index) => ({ id: `${id}:shot:${index}`, url: shot.url, thumb: shot.thumb || shot.url, kind: "image" }))
      : [];
    const summary = typeof parsed.summary === "string" ? parsed.summary.trim() : "";
    if (about.length || shots.length || summary) page = { about, shots, summary };
  } catch (error) {
    // 没有对应文件是常态，不刷日志。
  }

  if (pages.size >= KEEP) pages.delete(pages.keys().next().value);
  pages.set(id, page);
  return page;
}

/** 直接按某个游戏取页面（TitleID 或跨区标题匹配）。 */
export function pageFor(game) {
  return readPage(matchPage(game));
}

/** 把页面内容合并进 game：介绍与截图优先用本地数据。 */
export function applyPage(game, page) {
  if (!page || !game) return game;
  return {
    ...game,
    about: page.about.length ? page.about : game.about,
    shots: page.shots.length ? page.shots : game.shots,
    summary: page.summary || game.summary || "",
  };
}

export function clearPageCache() {
  pages = new Map();
}

/**
 * 组件里同步取页面：文件很小，首帧即可拿到介绍，详情页不会先空一块再跳出来。
 * 库刷新后由调用方 clearPageCache() 失效。
 */
export function usePage(game) {
  const [page, setPage] = useState(() => pageFor(game));
  useEffect(() => {
    setPage(pageFor(game));
  }, [game?.id]);
  return page;
}

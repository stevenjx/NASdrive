// manifest 条目 → NASdrive 现有组件能直接渲染的 game 形状。
//
// 卡片、Spotlight、详情页、筛选、搜索都只依赖这些字段：
//   id / title / platform(s) / genres / sizeGb / metacritic / year / releaseDate
//   developer / publisher / about / shots / art.cover / art.hero / art.logo
// 因此 NAS 库和原来的静态 catalog 对 UI 完全同构，布局与交互不需要改。

import { absoluteURL } from "./api.js";
import { toSimplified } from "../i18n/tradsimp.js";

// Bangumi 的「游戏类型」是自由文本，主流写法是缩写（AAVG / ARPG / ADV ...），
// 卡片上直接显示没人看得懂。这里换成完整名称；表里没有的自由描述（如「3D动作平台」）
// 原样保留，不丢信息。
var ABBREVIATIONS = {
  AAVG: "Action Adventure",
  ACT: "Action",
  ARPG: "Action RPG",
  RPG: "Role-Playing Game",
  ADV: "Adventure",
  TPS: "Third-Person Shooter",
  FPS: "First-Person Shooter",
  STG: "Shooter",
  SLG: "Strategy",
  SIM: "Simulation",
  RAC: "Racing",
  SPG: "Sports",
  FTG: "Fighting",
  PUZ: "Puzzle",
  MUG: "Music/Rhythm",
  TAB: "Board Game",
};

var SYNONYMS = {
  "Role Playing Game (RPG)": "Role-Playing Game",
  "Role Playing Games": "Role-Playing Game",
  "Role-playing": "Role-Playing Game",
  Simulator: "Simulation",
  "Driving/Racing": "Racing",
};

/** "ACT (狩猎动作游戏)" 与 "ACT 3D动作平台" 都只取开头的缩写部分。 */
function fullName(raw) {
  const text = String(raw).trim();
  if (!text) return "";
  const head = text.split(/[\s(（]/)[0].toUpperCase();
  return ABBREVIATIONS[head] ?? SYNONYMS[text] ?? text;
}

function platformOf(entry) {
  const value = String(entry.platform || "PS5").toUpperCase();
  return value === "PS4" ? "ps4" : "ps5";
}

/** ps5-manager 的类型串里可能有 "Action / Adventure"，拆成两个标签。 */
function normalizeGenres(genres) {
  const list = Array.isArray(genres) ? genres : [];
  const out = [];
  for (const raw of list) {
    for (const part of String(raw).split(" / ")) {
      const name = fullName(part);
      if (name && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

function yearOf(date) {
  const match = /^(\d{4})/.exec(String(date || ""));
  return match ? Number(match[1]) : 0;
}

/** 段落数组：服务端已经把多段简介拆好；没有时退回 summary。 */
function aboutOf(entry) {
  const about = Array.isArray(entry.about) ? entry.about.filter((text) => String(text).trim()) : [];
  if (about.length) return about.map((text) => String(text));
  const summary = String(entry.summary || "").trim();
  return summary ? [summary] : [];
}

function shotsOf(entry, server) {
  const paths = Array.isArray(entry.screenshots) ? entry.screenshots : [];
  return paths
    .map((path, index) => {
      const url = absoluteURL(server, path);
      return url ? { id: `${entry.id}:shot:${index}`, url, thumb: url, kind: "image" } : null;
    })
    .filter(Boolean);
}

export function toGame(entry, server) {
  const platform = platformOf(entry);
  const sizeBytes = Number(entry.size_bytes) || 0;
  const rating = Number(entry.rating) || 0;
  const releaseDate = entry.release_date || "";
  return {
    // TitleID 就是稳定主键：收藏、最近浏览、安装记录都按它记。
    id: entry.id,
    titleId: entry.id,
    // 港版 / 台版主机给的显示名是繁体，界面字体只有简体字形，先转再显示。
    title: toSimplified(entry.title || entry.id),
    platform,
    platforms: [platform],
    genres: normalizeGenres(entry.genres),
    sizeGb: sizeBytes ? sizeBytes / 1e9 : null,
    sizeBytes,
    metacritic: rating > 0 ? rating : null,
    year: Number(entry.year) || yearOf(releaseDate),
    releaseDate,
    developer: entry.developer || "",
    publisher: entry.publisher || "",
    about: aboutOf(entry),
    shots: shotsOf(entry, server),
    features: [],
    art: {
      cover: absoluteURL(server, entry.cover_url),
      coverFallbacks: [],
      hero: entry.hero_url ? absoluteURL(server, entry.hero_url) : "",
      logo: entry.logo_url ? absoluteURL(server, entry.logo_url) : "",
      // PlayStation 官方 logo 多为 3:1 左右；GameLogo 用它决定绘制框。
      logoAspect: 3.2,
      tint: "#17171a",
    },
    nas: {
      titleId: entry.id,
      // 原始标题（通常是英文文件名 / PKG TITLE），用于匹配不同区的同名游戏介绍。
      originalTitle: entry.original_title || "",
      gameId: Number(entry.game_id) || 0,
      version: entry.version || "",
      region: entry.region || "",
      packageCount: Number(entry.package_count) || 1,
      hasPatch: Boolean(entry.has_patch),
      hasDlc: Boolean(entry.has_dlc),
      sizeBytes,
      baseSize: Number(entry.base_size) || 0,
      contentId: entry.content_id || "",
      updatedAt: entry.updated_at || "",
      server,
    },
  };
}

/** manifest 是对象数组；按名称排序，让每次打开的顺序稳定。 */
export function toGames(payload, server) {
  const games = Array.isArray(payload?.games) ? payload.games : [];
  return games
    .filter((entry) => entry && entry.id)
    .map((entry) => toGame(entry, server))
    .sort((a, b) => a.title.localeCompare(b.title));
}

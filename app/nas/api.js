// ps5-manager 客户端：本地商店唯一的数据来源。
//
// 服务端接口（见 ps5-manager/internal/server/overdrive.go，协议 v2）：
//   GET /api/overdrive/ping                 探活，秒回，不查库
//   GET /api/overdrive/manifest             完整商品清单（卡片 / Spotlight / 筛选所需字段）
//   GET /api/overdrive/games/{titleId}      单款详情（长简介、截图、包清单）
//   GET /api/overdrive/releases/{titleId}   本体 → 补丁 → DLC 的直装地址
//   GET /api/overdrive/cover/{id}           竖版封面
//   GET /api/overdrive/art/{id}?kind=       高清素材（hero / logo / screenshot）
//
// 清单里的素材是相对路径，客户端拼上自己实际连通的 host（Docker 桥接下最可靠）。

import { Http } from "@ps5-react/core";

export const DEFAULT_PORT = 8280;
export const API_VERSION = 2;
export const SERVICE = "ps5-manager";

export function serverURL(server) {
  return `http://${server.host}:${server.port}`;
}

/** 服务端给的是相对素材地址（/api/overdrive/cover/1），拼上 host 才能给 <Image> 用。 */
export function absoluteURL(server, path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  return serverURL(server) + (path.startsWith("/") ? path : `/${path}`);
}

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/** 给 Http.request 加超时：原生请求本身没有 deadline，卡住时靠 AbortController 收尾。 */
async function withTimeout(ms, run) {
  if (!ms || typeof AbortController !== "function") return run(null);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

export async function requestJSON(server, path, { signal, timeoutMs = 8000, maxBytes } = {}) {
  const url = serverURL(server) + path;
  let response;
  try {
    response = await withTimeout(timeoutMs, (own) => Http.request(url, maxBytes ? { signal: own ?? signal, maxBytes } : { signal: own ?? signal }));
  } catch (error) {
    if (error?.name === "AbortError") throw failure("timeout", `${url}: timed out`);
    throw failure("offline", `${url}: ${error?.message || error}`);
  }
  if (!response.ok) throw failure("http", `${url}: HTTP ${response.status}`);
  try {
    return await response.json();
  } catch (error) {
    throw failure("bad-json", `${url}: ${error?.message || error}`);
  }
}

/** 探活并校验身份：同网段别的服务也可能占着 8280，不能只看端口通。 */
export async function ping(server, options = {}) {
  const body = await requestJSON(server, "/api/overdrive/ping", { timeoutMs: 4000, ...options });
  if (body?.service !== SERVICE) {
    throw failure("not-manager", `not a ps5-manager: ${server.host}:${server.port}`);
  }
  return body;
}

export function manifest(server, options = {}) {
  // 清单可能包含上千款游戏；原生 HTTP 默认只接收 1 MiB，这里放宽到上限 4 MiB。
  return requestJSON(server, "/api/overdrive/manifest", {
    timeoutMs: 20000,
    maxBytes: 4 * 1024 * 1024,
    ...options,
  });
}

export function game(server, titleId, options = {}) {
  return requestJSON(server, `/api/overdrive/games/${encodeURIComponent(titleId)}`, {
    timeoutMs: 10000,
    ...options,
  });
}

export function releases(server, titleId, options = {}) {
  return requestJSON(server, `/api/overdrive/releases/${encodeURIComponent(titleId)}`, {
    timeoutMs: 8000,
    ...options,
  });
}

// ps5-manager 客户端：本地商店唯一的数据来源。
//
// 服务端接口（见 ps5-manager/internal/server/overdrive.go，协议 v2）：
//   GET /api/overdrive/ping                 探活，秒回，不查库
//   GET /api/overdrive/manifest             完整商品清单（带 ETag，没变时回 304）
//   GET /api/overdrive/games/{titleId}      单款详情（长简介、截图、包清单）
//   GET /api/overdrive/releases/{titleId}   本体 → 补丁 → DLC 的直装地址
//   GET /api/overdrive/cover/{id}           竖版封面
//   GET /api/overdrive/art/{id}?kind=       高清素材（hero / logo / screenshot）
//
// 清单里的素材是相对路径，客户端拼上自己实际连通的 host（Docker 桥接下最可靠）。

import { Http } from "@ps5-react/core";

export const DEFAULT_PORT = 8280;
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

/**
 * 发一次请求并返回原始响应。
 *
 * 与 requestJSON 分开是因为清单同步要自己看 status（304 不是错误）和响应头（ETag），
 * 不能再由这里替它把非 2xx 一律当失败。
 */
async function requestRaw(server, path, { signal, timeoutMs = 8000, maxBytes, headers } = {}) {
  const url = serverURL(server) + path;
  try {
    const response = await withTimeout(timeoutMs, (own) =>
      Http.request(url, { signal: own ?? signal, maxBytes, headers }));
    return { url, response };
  } catch (error) {
    if (error?.name === "AbortError") throw failure("timeout", `${url}: timed out`);
    throw failure("offline", `${url}: ${error?.message || error}`);
  }
}

export async function requestJSON(server, path, options = {}) {
  const { url, response } = await requestRaw(server, path, options);
  if (!response.ok) {
    const error = failure("http", `${url}: HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  try {
    return await response.json();
  } catch (error) {
    throw failure("bad-json", `${url}: ${error?.message || error}`);
  }
}

/** 探活并校验身份：同网段别的服务也可能占着 8280，不能只看端口通。 */
export async function ping(server, options = {}) {
  let body;
  try {
    body = await requestJSON(server, "/api/overdrive/ping", { timeoutMs: 4000, ...options });
  } catch (error) {
    // 旧版 ps5-manager 没有 /api/overdrive/*，回 404。这条要和「网络不通」分开报：
    // 网络是通的、服务在跑，只是镜像太旧，用户该去更新而不是查路由。
    if (error?.status === 404) {
      throw failure("old-server", `${server.host}:${server.port} 没有 /api/overdrive/ping（HTTP 404），ps5-manager 需要更新`);
    }
    throw error;
  }
  if (body?.service !== SERVICE) {
    throw failure("not-manager", `not a ps5-manager: ${server.host}:${server.port}`);
  }
  return body;
}

/**
 * 清单同步：带上缓存的 ETag 问一次，服务端说"没变"就不重下。
 *
 * 返回 { notModified, etag, payload }：
 *   notModified = true  → payload 为 null，调用方用自己缓存的那份
 *   notModified = false → payload 是新清单，etag 是服务端给的校验值（可能为空）
 *
 * 服务端只在内容真的变了时才换 ETag（ps5-manager 把 generated_at 排除在摘要外），
 * 所以命中率很高：库没动就一直是 304。
 */
export async function manifestSync(server, { etag = "", signal } = {}) {
  // 清单可能包含上千款游戏；原生 HTTP 默认只接收 1 MiB，这里放宽到上限 4 MiB。
  const { url, response } = await requestRaw(server, "/api/overdrive/manifest", {
    signal,
    timeoutMs: 20000,
    maxBytes: 4 * 1024 * 1024,
    headers: etag ? { "If-None-Match": etag } : undefined,
  });
  // 304 说明手里那份还是最新的；响应头里的 etag 可能缺席，沿用发出去的那个。
  if (response.status === 304) return { notModified: true, etag, payload: null };
  if (!response.ok) throw failure("http", `${url}: HTTP ${response.status}`);
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw failure("bad-json", `${url}: ${error?.message || error}`);
  }
  return { notModified: false, etag: response.headers?.etag || "", payload };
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

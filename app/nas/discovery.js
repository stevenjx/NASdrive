// 局域网自动发现 ps5-manager。
//
// 三级：
//   1. 上次成功的地址（settings.json 的 ps5manager 字段），开机先试，省掉广播等待
//   2. UDP 广播（LocalNetwork.broadcast）问一句，ps5-manager 的 beacon 原路回 JSON
//   3. 手动输入 IP:端口（某些网络屏蔽广播，或 Docker 用了桥接网络没映射 UDP）
//
// 广播应答与手动地址都必须再调 /api/overdrive/ping 复核身份，
// 避免同网段别的服务占用 48620 / 8280 时被误认成 NAS。

import { LocalNetwork } from "@ps5-react/core";
import { loadList, saveList } from "../state/saved.js";
import { DEFAULT_PORT, ping } from "./api.js";

export const DISCOVERY_PORT = 48620;
export const PROBE = "NASDRIVE/2 DISCOVER ps5-manager";

// 广播没收到应答时再发一次（UDP 不重传，丢包很常见）。
var BROADCAST_ATTEMPTS = 2;

var SETTINGS = "settings.json";

function settings() {
  try {
    return loadList(SETTINGS, "settings");
  } catch {
    return {};
  }
}

/** 上次连上的服务器，开机先试它。 */
export function cachedServer() {
  const saved = settings().ps5manager;
  if (!saved || typeof saved.host !== "string" || !saved.host) return null;
  const port = Number(saved.port);
  return {
    host: saved.host,
    port: port > 0 && port <= 65535 ? port : DEFAULT_PORT,
    name: typeof saved.name === "string" ? saved.name : saved.host,
  };
}

/**
 * 上次连上的地址，作为手动输入框的初值；没连过就是空串。
 *
 * 默认端口不写出来，少几个字符，用户改错位也少一点。
 */
export function cachedAddress() {
  const server = cachedServer();
  if (!server) return "";
  return server.port === DEFAULT_PORT ? server.host : `${server.host}:${server.port}`;
}

export function rememberServer(server) {
  if (!server?.host) return;
  const { ps5manager: _old, ...rest } = settings();
  saveList(SETTINGS, "settings", {
    ...rest,
    ps5manager: { host: server.host, port: server.port, name: server.name ?? "" },
  });
}

export function forgetServer() {
  const { ps5manager: _old, ...rest } = settings();
  saveList(SETTINGS, "settings", rest);
}

function parseReply(reply) {
  let info = null;
  try {
    info = JSON.parse(reply.text);
  } catch {
    info = null;
  }
  const port = Number(info?.http_port);
  return {
    host: reply.address,
    port: port > 0 && port <= 65535 ? port : DEFAULT_PORT,
    name: typeof info?.name === "string" && info.name ? info.name : reply.address,
    api: Number(info?.api) || 1,
  };
}

/**
 * 广播发现所有可用的 ps5-manager。
 * @returns {Promise<Array<{host, port, name, version?, api?, games?}>>}
 */
export async function discoverServers({ timeoutMs = 1800, maxReplies = 8, signal } = {}) {
  // 广播走 UDP，单包丢了就一条应答都收不到；服务端只应答、不主动广播，
  // 所以没收到应答时再发一次，第二次超时缩短一点，两次加起来仍比让用户
  // 去点「重新搜索」便宜。发送本身失败（没有可用网卡 / 广播被系统拒）才算错。
  const candidates = [];
  const seen = new Set();
  let sendFailure = null;
  for (let attempt = 1; attempt <= BROADCAST_ATTEMPTS; attempt++) {
    let replies;
    try {
      replies = await LocalNetwork.broadcast({
        port: DISCOVERY_PORT,
        message: PROBE,
        timeoutMs: attempt === 1 ? timeoutMs : Math.round(timeoutMs * 0.7),
        maxReplies,
        signal,
      });
    } catch (error) {
      sendFailure = error;
      if (signal?.aborted) break;
      continue;
    }
    sendFailure = null;
    for (const reply of replies) {
      const candidate = parseReply(reply);
      if (!candidate.host || seen.has(`${candidate.host}:${candidate.port}`)) continue;
      seen.add(`${candidate.host}:${candidate.port}`);
      candidates.push(candidate);
    }
    if (candidates.length) break;
  }

  if (!candidates.length && sendFailure) {
    const failure = new Error(`broadcast failed: ${sendFailure?.message || sendFailure}`);
    failure.code = "broadcast";
    throw failure;
  }

  // 并行复核：候选多时逐个等 2.5 秒会让"扫描"看起来卡住。
  const checks = await Promise.all(
    candidates.map(async (candidate) => {
      try {
        const pong = await ping(candidate, { timeoutMs: 2500, signal });
        return {
          host: candidate.host,
          port: candidate.port,
          name: pong.name || candidate.name,
          version: pong.version,
          api: Number(pong.api) || candidate.api,
          games: Number(pong.games) || 0,
          platforms: pong.platform ?? [],
        };
      } catch (error) {
        // 同网段别的服务回了广播：跳过，不打断其它候选。
        console.log(`[nas] ${candidate.host}:${candidate.port} 不是 ps5-manager: ${error.message}`);
        return null;
      }
    })
  );
  return checks.filter(Boolean);
}

/** 直接验证一个已知地址（手动填写的地址也走这里）。 */
export async function verifyServer(host, port = DEFAULT_PORT, { signal, timeoutMs = 4000 } = {}) {
  const server = { host: String(host).trim(), port: Number(port) || DEFAULT_PORT };
  if (!server.host) throw new Error("empty host");
  const pong = await ping(server, { signal, timeoutMs });
  return {
    ...server,
    name: pong.name || server.host,
    version: pong.version,
    api: Number(pong.api) || 1,
    games: Number(pong.games) || 0,
    platforms: pong.platform ?? [],
  };
}

/**
 * 发现流程：缓存地址 → 广播。
 * 返回第一个可用的服务器，找不到返回 null（广播本身失败时抛出，便于区分"没服务"和"网络不通"）。
 */
export async function findServer({ signal, skipCache = false } = {}) {
  if (!skipCache) {
    const cached = cachedServer();
    if (cached) {
      try {
        const server = await ping(cached, { signal, timeoutMs: 3000 });
        const found = { ...cached, name: server.name || cached.name, version: server.version, api: Number(server.api) || 1, games: Number(server.games) || 0 };
        rememberServer(found);
        return { server: found, via: "cache" };
      } catch (error) {
        console.log(`[nas] 缓存的 ${cached.host}:${cached.port} 不可用: ${error.message}`);
      }
    }
  }
  const servers = await discoverServers({ signal });
  if (!servers.length) return null;
  rememberServer(servers[0]);
  return { server: servers[0], via: "broadcast", all: servers };
}

/** 解析手输地址：支持 "192.168.1.10"、"192.168.1.10:8280"、"http://nas.local:8280"。 */
export function parseAddress(text) {
  let value = String(text || "").trim();
  value = value.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (!value) return null;
  const [host, port] = value.split(":");
  if (!host) return null;
  const number = Number(port);
  return { host, port: number > 0 && number <= 65535 ? number : DEFAULT_PORT };
}

// 本地商店的数据层：发现 NAS → 拉清单 → 灌进 catalog。
//
// 整个应用只有这里会碰网络。界面读到的就是 catalog 里的内存数组，
// 因此卡片、滑轨、筛选、搜索全部保持原样。
//
// 清单按 ETag 同步：服务端说没变就复用上次落盘的那份（nas/manifest-cache.js）。

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { setLibrary } from "../state/catalog.js";
import { manifestSync } from "./api.js";
import { discoverServers, findServer, forgetServer, parseAddress, rememberServer, verifyServer } from "./discovery.js";
import { read as readManifest, write as writeManifest } from "./manifest-cache.js";
import { toGames } from "./model.js";

const LibraryContext = createContext(null);

const IDLE = {
  status: "idle",
  server: null,
  servers: [],
  games: 0,
  totalBytes: 0,
  error: "",
  errorCode: "",
  via: "",
  // 未连上时后台自动重试的轮次（0 = 没在重试），服务器页用它显示「正在自动重试」。
  retries: 0,
};

// 没连上就一直重试：NAS 比 PS5 晚开机、Wi-Fi 刚重连、用户先开主机后开 NAS，
// 都靠它自己恢复，不用退回「服务器」页手动按搜索。一分钟一次，代价可以忽略。
const RETRY_DELAYS = [5000, 10000, 20000, 40000, 60000];

function messageOf(error) {
  return error?.message || String(error);
}

/**
 * 拉清单，能复用缓存就不重下。
 *
 * 库没变时服务端回 304，直接拿上次落盘的那份：省掉几 MB 传输，也省掉重新解析。
 * 缓存读不出来（换了服务器 / 文件坏了）就退化成一次完整请求。
 */
async function syncManifest(server) {
  const cached = readManifest(server);
  const result = await manifestSync(server, { etag: cached?.etag });
  if (result.notModified) {
    // 只有手里有缓存才会带 etag 去问，正常一定命中；万一读不出来就重问一次，别把库清空。
    return cached ? cached.payload : (await manifestSync(server)).payload;
  }
  writeManifest(server, result.etag, result.payload);
  return result.payload;
}

export function LibraryProvider({ children }) {
  // 首帧就是"正在查找"：否则连接页会闪一下"没找到"。
  const [state, setState] = useState({ ...IDLE, status: "connecting" });
  const live = useRef(true);
  const busy = useRef(false);
  const retryTimer = useRef(null);
  const retryCount = useRef(0);
  // 每次「谁该赢」的意图变化都 +1。connect 的失败、load 的成功都只在
  // 自己仍是最后一轮时才写状态：否则用户手动填地址刚连上，一次更早发出、
  // 刚刚才超时的广播扫描会把界面改回「没找到」，人直接被踢回连接页。
  const attempt = useRef(0);
  // scheduleRetry 要能再次调 connect，而 connect 又要调 scheduleRetry：用 ref 打破循环依赖。
  const connectRef = useRef(null);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      if (retryTimer.current !== null) {
        clearTimeout(retryTimer.current);
        retryTimer.current = null;
      }
    };
  }, []);

  const clearRetry = useCallback(() => {
    if (retryTimer.current !== null) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
  }, []);

  /** 连上了：停掉重试并把计数清零。 */
  const stopRetry = useCallback(() => {
    clearRetry();
    retryCount.current = 0;
    setState((previous) => (previous.retries ? { ...previous, retries: 0 } : previous));
  }, [clearRetry]);

  /** 没连上：排下一次重试，间隔 5s → 10s → 20s → 40s → 60s 封顶。 */
  const scheduleRetry = useCallback(() => {
    if (!live.current) return;
    const delay = RETRY_DELAYS[Math.min(retryCount.current, RETRY_DELAYS.length - 1)];
    retryCount.current += 1;
    clearRetry();
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      if (live.current) void connectRef.current?.();
    }, delay);
    setState((previous) => ({ ...previous, retries: retryCount.current }));
  }, [clearRetry]);

  const load = useCallback(async (server, { via = "", id } = {}) => {
    // 没带 id 的调用（刷新、选服务器）自己就是最新意图。
    const mine = id ?? ++attempt.current;
    setState((previous) => ({ ...previous, status: "connecting", server, via, error: "", errorCode: "" }));
    const payload = await syncManifest(server);
    if (!live.current || attempt.current !== mine) return;
    const games = toGames(payload, server);
    setLibrary(games);
    const totalBytes = games.reduce((sum, game) => sum + (game.sizeBytes || 0), 0);
    setState((previous) => ({
      status: games.length ? "ready" : "empty",
      server: { ...server, name: payload?.name || server.name },
      // 保留扫描到的服务器列表，方便在服务器页切换。
      servers: previous.servers,
      games: games.length,
      totalBytes,
      error: "",
      errorCode: "",
      via,
      // 连上了就不再有「后台重试」这回事，顺手把计数清掉。
      retries: 0,
    }));
    rememberServer({ ...server, name: payload?.name || server.name });
  }, []);

  const connect = useCallback(async ({ skipCache = false } = {}) => {
    // 有别的连接动作在跑：排下一次，别让重试链断在这里。
    if (busy.current) {
      scheduleRetry();
      return;
    }
    busy.current = true;
    const id = ++attempt.current;
    setState((previous) => ({ ...previous, status: "connecting", error: "", errorCode: "" }));
    try {
      const found = await findServer({ skipCache });
      if (!live.current || attempt.current !== id) return;
      if (!found) {
        setLibrary([]);
        setState({ ...IDLE, status: "noserver" });
        scheduleRetry();
        return;
      }
      await load(found.server, { via: found.via, id });
      if (attempt.current !== id) return;
      stopRetry();
      if (live.current && found.all?.length) {
        setState((previous) => ({ ...previous, servers: found.all }));
      }
    } catch (error) {
      if (!live.current || attempt.current !== id) return;
      setLibrary([]);
      setState({
        ...IDLE,
        status: "error",
        error: messageOf(error),
        errorCode: error?.code || "",
      });
      scheduleRetry();
    } finally {
      busy.current = false;
    }
  }, [load, scheduleRetry, stopRetry]);

  connectRef.current = connect;

  const selectServer = useCallback(async (server) => {
    if (busy.current) return;
    busy.current = true;
    // 人已经指定了要连哪台，后台那轮广播就不必再跑。
    clearRetry();
    const id = ++attempt.current;
    try {
      await load(server, { via: "manual", id });
      if (attempt.current === id) stopRetry();
    } catch (error) {
      if (!live.current || attempt.current !== id) return;
      setState((previous) => ({
        ...previous,
        status: "error",
        error: messageOf(error),
        errorCode: error?.code || "",
      }));
    } finally {
      busy.current = false;
    }
  }, [clearRetry, load, stopRetry]);

  const scan = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const id = ++attempt.current;
    setState((previous) => ({ ...previous, status: "connecting", error: "", errorCode: "" }));
    try {
      const servers = await discoverServers({});
      if (!live.current || attempt.current !== id) return;
      setState((previous) => ({ ...previous, servers }));
      if (servers.length) {
        await load(servers[0], { via: "broadcast", id });
        if (attempt.current !== id) return;
        stopRetry();
        // load() 会重置状态，扫描结果要在它之后写回。
        setState((previous) => ({ ...previous, servers }));
      } else {
        setState((previous) => ({
          ...previous,
          status: previous.server ? previous.status : "noserver",
        }));
        scheduleRetry();
      }
    } catch (error) {
      if (!live.current || attempt.current !== id) return;
      setState((previous) => ({
        ...previous,
        status: previous.server ? previous.status : "error",
        error: messageOf(error),
        errorCode: error?.code || "",
      }));
      scheduleRetry();
    } finally {
      busy.current = false;
    }
  }, [load, scheduleRetry, stopRetry]);

  const addManual = useCallback(async (text) => {
    const address = parseAddress(text);
    if (!address) throw new Error("empty address");
    // 手动地址是用户明确指路：先停掉后台重试，并让在飞的扫描结果作废。
    clearRetry();
    const id = ++attempt.current;
    const server = await verifyServer(address.host, address.port);
    if (!live.current || attempt.current !== id) return server;
    await load(server, { via: "manual", id });
    stopRetry();
    return server;
  }, [clearRetry, load, stopRetry]);

  const forget = useCallback(() => {
    clearRetry();
    retryCount.current = 0;
    // 在飞的那一轮扫描也要作废，否则「忘记」之后它一成功就把人又连回来。
    attempt.current += 1;
    forgetServer();
    setLibrary([]);
    setState({ ...IDLE, status: "noserver" });
  }, [clearRetry]);

  useEffect(() => {
    void connect();
  }, [connect]);

  const value = useMemo(() => ({
    ...state,
    connect,
    refresh: () => {
      if (!state.server) return connect();
      const id = ++attempt.current;
      return load(state.server, { via: state.via || "refresh", id }).catch((error) => {
        if (!live.current || attempt.current !== id) return;
        setState((previous) => ({ ...previous, error: messageOf(error), errorCode: error?.code || "" }));
        // 服务器掉线（重启、换 IP）时重新走一遍发现流程，别让用户自己按搜索。
        scheduleRetry();
      });
    },
    scan,
    selectServer,
    addManual,
    forget,
  }), [state, connect, load, scan, selectServer, addManual, forget, scheduleRetry]);

  return createElement(LibraryContext.Provider, { value }, children);
}

export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("useLibrary outside LibraryProvider");
  return value;
}

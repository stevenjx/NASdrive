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
};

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

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const load = useCallback(async (server, { via = "" } = {}) => {
    setState((previous) => ({ ...previous, status: "connecting", server, via, error: "", errorCode: "" }));
    const payload = await syncManifest(server);
    const games = toGames(payload, server);
    setLibrary(games);
    const totalBytes = games.reduce((sum, game) => sum + (game.sizeBytes || 0), 0);
    if (!live.current) return;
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
    }));
    rememberServer({ ...server, name: payload?.name || server.name });
  }, []);

  const connect = useCallback(async ({ skipCache = false } = {}) => {
    if (busy.current) return;
    busy.current = true;
    setState((previous) => ({ ...previous, status: "connecting", error: "", errorCode: "" }));
    try {
      const found = await findServer({ skipCache });
      if (!live.current) return;
      if (!found) {
        setLibrary([]);
        setState({ ...IDLE, status: "noserver" });
        return;
      }
      await load(found.server, { via: found.via });
      if (live.current && found.all?.length) {
        setState((previous) => ({ ...previous, servers: found.all }));
      }
    } catch (error) {
      if (!live.current) return;
      setLibrary([]);
      setState({
        ...IDLE,
        status: "error",
        error: messageOf(error),
        errorCode: error?.code || "",
      });
    } finally {
      busy.current = false;
    }
  }, [load]);

  const selectServer = useCallback(async (server) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await load(server, { via: "manual" });
    } catch (error) {
      if (!live.current) return;
      setState((previous) => ({
        ...previous,
        status: "error",
        error: messageOf(error),
        errorCode: error?.code || "",
      }));
    } finally {
      busy.current = false;
    }
  }, [load]);

  const scan = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setState((previous) => ({ ...previous, status: "connecting", error: "", errorCode: "" }));
    try {
      const servers = await discoverServers({});
      if (!live.current) return;
      setState((previous) => ({ ...previous, servers }));
      if (servers.length) {
        await load(servers[0], { via: "broadcast" });
        // load() 会重置状态，扫描结果要在它之后写回。
        if (live.current) setState((previous) => ({ ...previous, servers }));
      } else {
        setState((previous) => ({
          ...previous,
          status: previous.server ? previous.status : "noserver",
        }));
      }
    } catch (error) {
      if (!live.current) return;
      setState((previous) => ({
        ...previous,
        status: previous.server ? previous.status : "error",
        error: messageOf(error),
        errorCode: error?.code || "",
      }));
    } finally {
      busy.current = false;
    }
  }, [load]);

  const addManual = useCallback(async (text) => {
    const address = parseAddress(text);
    if (!address) throw new Error("empty address");
    const server = await verifyServer(address.host, address.port);
    await load(server, { via: "manual" });
    return server;
  }, [load]);

  const forget = useCallback(() => {
    forgetServer();
    setLibrary([]);
    setState({ ...IDLE, status: "noserver" });
  }, []);

  useEffect(() => {
    void connect();
  }, [connect]);

  const value = useMemo(() => ({
    ...state,
    connect,
    refresh: () =>
      state.server
        ? load(state.server, { via: state.via || "refresh" }).catch((error) => {
            if (live.current) {
              setState((previous) => ({ ...previous, error: messageOf(error), errorCode: error?.code || "" }));
            }
          })
        : connect(),
    scan,
    selectServer,
    addManual,
    forget,
  }), [state, connect, load, scan, selectServer, addManual, forget]);

  return createElement(LibraryContext.Provider, { value }, children);
}

export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("useLibrary outside LibraryProvider");
  return value;
}

// 从 NAS 下载 PKG 并交给主机安装服务。
//
// 一次只装一款：主机安装服务本身是串行的，并发只会让进度互相打架。
// 队列允许预先排多款，装完一款自动开始下一款。
//
// 与在线商店时代的下载队列不同，这里没有分片、镜像、解压、浏览器验证：
// 只有「从局域网 HTTP 拉一个 .pkg → Packages.install → 删掉临时文件」。

import { Downloads, FileSystem, Packages, Platform } from "@ps5-react/core";
import { loadList, saveList } from "../state/saved.js";
import { MARGIN2 } from "../state/space.js";
import { storageRoots } from "../state/downloads.js";
import { releases as fetchReleases } from "./api.js";

var FOLDER = "nasdrive-install";
var HISTORY = "installs.json";
var KEEP = 40;
var LIVE = ["preparing", "downloading", "installing"];

function safeSegment(text) {
  return String(text || "")
    .replace(/[\\/\0]/g, "_")
    .replace(/^\.+$/, "_")
    .slice(0, 120);
}

function fileName(release, titleId) {
  const raw = safeSegment(release.filename) || `${titleId}.pkg`;
  return /\.pkg$/i.test(raw) ? raw : `${raw}.pkg`;
}

function freeBytes(root) {
  try {
    return FileSystem.diskUsage(root).free;
  } catch {
    return null;
  }
}

function roots() {
  try {
    const list = storageRoots();
    return Array.isArray(list) && list.length ? list : ["/data"];
  } catch {
    return ["/data"];
  }
}

/** 选一个装得下的盘：优先内置 /data，空间不够再看 USB。 */
function pickRoot(bytes) {
  const need = bytes + MARGIN2;
  const candidates = roots().map((root) => ({ root, free: freeBytes(root) }));
  const fits = candidates.find((item) => item.free != null && item.free >= need);
  if (fits) return fits;
  const known = candidates.filter((item) => item.free != null).sort((a, b) => b.free - a.free)[0];
  const error = new Error("no space");
  error.code = "no-space";
  error.need = need;
  error.root = known?.root ?? "/data";
  error.free = known?.free ?? 0;
  throw error;
}

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function historyOf(jobs) {
  return jobs
    .filter((job) => ["done", "error", "cancelled"].includes(job.phase))
    .slice(0, KEEP)
    .map((job) => ({
      id: job.id,
      gameId: job.gameId,
      title: job.title,
      titleId: job.titleId,
      cover: job.cover,
      sizeBytes: job.sizeBytes,
      phase: job.phase,
      error: job.error || "",
      errorCode: job.errorCode || "",
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
    }));
}

/**
 * 安装队列。模块级单例：离开页面再回来时进度还在。
 *
 * job 的字段：
 *   phase      queued | preparing | downloading | installing | done | error | cancelled
 *   title      游戏名
 *   titleId    TitleID
 *   step/totalSteps   当前第几个包 / 共几个（本体、补丁、DLC）
 *   received/bytes    当前阶段已写字节 / 总字节
 *   fraction   0..1，跨全部包的总进度
 *   root       目标盘
 *   file       当前文件路径
 *   error      失败原因
 */
export function createInstallQueue() {
  const listeners = new Set();
  let jobs = [];
  let task = null;
  let running = null;
  let cancelled = false;
  let currentFile = "";

  // 上次运行留下的记录：只保留已结束的；中断的标记出来，避免界面显示一个永远 0% 的任务。
  try {
    const saved = loadList(HISTORY, "installs");
    if (Array.isArray(saved)) {
      jobs = saved
        .filter((item) => item && item.id && item.titleId)
        .map((item) => ({
          ...item,
          phase: item.phase === "done" ? "done" : "cancelled",
          error: item.phase === "done" ? "" : item.error || "",
        }));
    }
  } catch {
    jobs = [];
  }

  const snapshot = () => jobs.map((job) => ({ ...job }));

  const emit = () => {
    const list = snapshot();
    for (const listener of listeners) {
      try {
        listener(list);
      } catch (error) {
        console.error("[nas] install listener failed:", error);
      }
    }
  };

  const persist = () => {
    try {
      saveList(HISTORY, "installs", historyOf(jobs));
    } catch (error) {
      console.log(`[nas] install history not saved: ${error.message}`);
    }
  };

  const patch = (id, fields) => {
    jobs = jobs.map((job) => (job.id === id ? { ...job, ...fields } : job));
    emit();
  };

  const cleanup = async (path) => {
    for (const target of [path, `${path}.complete`, `${path}.part`]) {
      try {
        if (FileSystem.exists(target)) await FileSystem.removeAsync(target);
      } catch (error) {
        console.log(`[nas] ${target} 未删除: ${error.message}`);
      }
    }
  };

  // ctx 是本次运行的不变量（目标盘、总字节、标题），与 jobs 数组里的可变更新解耦：
  // patch() 会替换数组里的对象，直接读 job 字段会读到旧值。
  async function installOne(ctx, release, index, baseBytes) {
    const dir = `${ctx.root}/${FOLDER}/${safeSegment(ctx.titleId)}`;
    const path = `${dir}/${fileName(release, ctx.titleId)}`;
    currentFile = path;
    FileSystem.mkdir(dir, { recursive: true });
    await cleanup(path);

    const size = Number(release.size_bytes) || 0;
    patch(ctx.id, {
      phase: "downloading",
      step: index + 1,
      file: path,
      received: 0,
      bytes: size,
      fraction: ctx.totalBytes ? baseBytes / ctx.totalBytes : 0,
    });

    task = Downloads.enqueue({ url: release.url, destination: path });
    task.subscribe((progress) => {
      const received = Number(progress.written ?? progress.received) || 0;
      const total = Number(progress.total) || size;
      patch(ctx.id, {
        received,
        bytes: total,
        fraction: ctx.totalBytes ? (baseBytes + received) / ctx.totalBytes : 0,
      });
    });
    await task.done;
    task = null;

    patch(ctx.id, { phase: "installing", received: 0, bytes: size });
    const install = Packages.install({ path, name: release.title || ctx.title });
    task = install;
    install.subscribe((progress) => {
      const written = Number(progress.written) || 0;
      const total = Number(progress.total) || size;
      patch(ctx.id, {
        received: written,
        bytes: total,
        fraction: ctx.totalBytes ? (baseBytes + (total ? (written / total) * size : 0)) / ctx.totalBytes : 0,
      });
    });
    await install.done;
    task = null;

    // 装完就删，避免一个 100GB 的游戏占两份空间。
    await cleanup(path);
    return size;
  }

  async function run(job) {
    const server = job.game?.nas?.server;
    const titleId = job.titleId;
    if (!server || !titleId) throw failure("no-server", "not a ps5-manager game");

    patch(job.id, { phase: "preparing" });
    const payload = await fetchReleases(server, titleId);
    const items = (payload?.releases ?? []).filter((release) => release?.url);
    if (!items.length) throw failure("no-releases", "no packages to install");

    const totalBytes = items.reduce((sum, release) => sum + (Number(release.size_bytes) || 0), 0);
    const target = pickRoot(totalBytes);
    patch(job.id, {
      root: target.root,
      totalBytes,
      totalSteps: items.length,
      bytes: totalBytes,
      sizeBytes: totalBytes,
    });

    const ctx = { id: job.id, root: target.root, totalBytes, titleId, title: job.title };
    let doneBytes = 0;
    for (let index = 0; index < items.length; index++) {
      if (cancelled) throw failure("cancelled", "cancelled");
      doneBytes += await installOne(ctx, items[index], index, doneBytes);
      patch(job.id, { totalBytes, fraction: totalBytes ? doneBytes / totalBytes : 1 });
    }

    patch(job.id, { phase: "done", fraction: 1, received: totalBytes, bytes: totalBytes, finishedAt: Date.now() });
    persist();
  }

  async function pump() {
    if (running) return;
    // jobs 是"最新在前"，队列要按加入顺序执行，所以取最后一个 queued。
    const queued = jobs.filter((job) => job.phase === "queued");
    const next = queued[queued.length - 1];
    if (!next) return;
    running = next.id;
    cancelled = false;
    try {
      await run(next);
    } catch (error) {
      const code = error?.code || "";
      if (cancelled || code === "cancelled") {
        if (currentFile) await cleanup(currentFile);
        patch(next.id, { phase: "cancelled", error: "", errorCode: "", finishedAt: Date.now() });
      } else {
        patch(next.id, {
          phase: "error",
          error: error?.message || String(error),
          errorCode: code,
          finishedAt: Date.now(),
        });
      }
      persist();
    } finally {
      running = null;
      task = null;
      currentFile = "";
      void pump();
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot());
      return () => listeners.delete(listener);
    },
    snapshot,
    busy() {
      return jobs.some((job) => LIVE.includes(job.phase) || job.phase === "queued");
    },
    active() {
      return jobs.find((job) => LIVE.includes(job.phase)) ?? null;
    },
    start(game) {
      if (!game?.nas?.server || !game?.nas?.titleId) {
        return Promise.reject(failure("not-nas", "not a ps5-manager game"));
      }
      if (Platform.OS !== "ps5") {
        return Promise.reject(failure("not-ps5", "install needs a PS5"));
      }
      const existing = jobs.find(
        (job) => job.titleId === game.nas.titleId && (LIVE.includes(job.phase) || job.phase === "queued")
      );
      if (existing) return Promise.resolve(existing.id);

      const job = {
        id: `${game.nas.titleId}-${Date.now()}`,
        gameId: game.id,
        title: game.title,
        titleId: game.nas.titleId,
        cover: game.art?.cover || "",
        sizeBytes: game.sizeBytes || 0,
        phase: "queued",
        step: 0,
        totalSteps: 0,
        received: 0,
        bytes: 0,
        totalBytes: 0,
        fraction: 0,
        root: "",
        file: "",
        error: "",
        errorCode: "",
        startedAt: Date.now(),
        finishedAt: 0,
        game,
      };
      jobs = [job, ...jobs];
      emit();
      void pump();
      return Promise.resolve(job.id);
    },
    cancel(id) {
      const job = jobs.find((item) => item.id === id);
      if (!job) return;
      if (job.phase === "queued") {
        patch(id, { phase: "cancelled", finishedAt: Date.now() });
        persist();
        return;
      }
      if (!LIVE.includes(job.phase)) return;
      cancelled = true;
      try {
        task?.cancel();
      } catch (error) {
        console.log(`[nas] cancel: ${error.message}`);
      }
    },
    retry(id) {
      const job = jobs.find((item) => item.id === id);
      if (!job || !job.game) return;
      jobs = jobs.filter((item) => item.id !== id);
      emit();
      void this.start(job.game);
    },
    remove(id) {
      const job = jobs.find((item) => item.id === id);
      if (!job) return;
      // 运行中的任务不能只从列表里消失：先取消，等状态机收尾。
      if (LIVE.includes(job.phase) || job.phase === "queued") {
        this.cancel(id);
        return;
      }
      jobs = jobs.filter((item) => item.id !== id);
      emit();
      persist();
    },
    clearFinished() {
      jobs = jobs.filter((job) => LIVE.includes(job.phase) || job.phase === "queued");
      emit();
      persist();
    },
  };
}

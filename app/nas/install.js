// 从 NAS 把 PKG 交给主机安装服务。
//
// 一次只装一款：主机安装服务本身是串行的，并发只会让进度互相打架。
// 队列允许预先排多款，装完一款自动开始下一款。
//
// 不落包：把 NAS 的 http 地址直接交给安装服务，它一边取一边装。原先的做法是先
// 下载到本机再安装，那是两份空间（一个 100GB 的游戏要 200GB），而且内置盘上的
// 临时包一旦下载失败还得清场。服务自己取流，这两件事都不存在。
//
// 这也让「选哪块盘」不再是「临时包放哪」——它只影响界面上的说明。
// 游戏最终写到哪由主机的「设置 → 存储 → 保存位置」决定，应用改不了（安装服务
// 没有对应的接口），所以界面上不能承诺「会装到这块盘」。

import { Packages, Platform } from "@ps5-react/core";
import { loadList, saveList } from "../state/saved.js";
import { storageRoots } from "../state/downloads.js";
import { releases as fetchReleases } from "./api.js";

var HISTORY = "installs.json";
var KEEP = 40;
var LIVE = ["preparing", "downloading", "installing"];
var FINISHED = ["done", "error", "cancelled"];

// 选盘：只是给界面一个「装到哪」的标识。不落包之后，磁盘空间不再参与判断。
function roots() {
  try {
    const list = storageRoots();
    return Array.isArray(list) && list.length ? list : ["/data"];
  } catch {
    return ["/data"];
  }
}

/**
 * 挑一块「装目标盘」。
 *
 * 不落包了，所以这里不再看剩余空间——包是主机自己取到内部暂存区的，那块盘满不满
 * 跟安装没关系；游戏最终写到哪又由主机设置决定，应用判断不了。这里只剩一件事：
 * 手上要有一个盘的标识给界面用。
 *
 * preferred 是用户在详情页选的那块盘，选了就用它，不换盘——悄悄换掉等于没选。
 * 没指定（网页端下发安装命令，那边没有选盘的地方）时按老规矩内置优先。
 */
function pickRoot(preferred) {
  const list = roots();
  return preferred && list.includes(preferred) ? preferred : list[0] || "/data";
}

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

// 原生侧的失败串已经是「Packages.install <路径>: <原因> (0x码)」，runtime 又把它整个当成
// 错误再包一层调用名，界面上就成了两遍「Packages.install …」。路径在卡片底部已经单独显示，
// 这里只留原因和错误码——否则两行字全被路径占满，真正的原因和错误码一个字都看不到。
var NATIVE_LABEL = /^(?:Packages\.(?:install|uninstall)\s[^:]*:\s*)+/;
function reasonOf(message) {
  const text = String(message || "").trim();
  return text.replace(NATIVE_LABEL, "") || text;
}

/** 一条记录的落盘形状。没跑完的必须带上服务器地址与标题，否则重启后没法重新排队。 */
function recordOf(job) {
  const record = {
    id: job.id,
    gameId: job.gameId,
    title: job.title,
    titleId: job.titleId,
    cover: job.cover,
    sizeBytes: job.sizeBytes,
    phase: job.phase,
    error: job.error || "",
    errorCode: job.errorCode || "",
    // 选盘也存下来：重启后接着装的那一款要落回用户选过的盘。
    root: job.root || "",
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
  };
  if (job.game?.nas?.server) {
    record.game = {
      id: job.gameId,
      title: job.title,
      sizeBytes: job.sizeBytes,
      art: { cover: job.cover },
      nas: { server: job.game.nas.server, titleId: job.titleId },
    };
  }
  return record;
}

/** 未完成的一律存下来；已完成的最多留 KEEP 条，免得文件无限长。 */
function recordsOf(jobs) {
  let kept = 0;
  return jobs
    .filter((job) => {
      if (!FINISHED.includes(job.phase)) return true;
      kept += 1;
      return kept <= KEEP;
    })
    .map(recordOf);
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
 *   speed      当前速度（字节/秒），非进行中时为 0
 *   eta        预计剩余秒数，速度未知时为 0
 *   root       目标盘：入队时是用户选的盘，开跑后是实际落包的那块
 *   file       当前文件路径
 *   error      失败原因
 */
export function createInstallQueue() {
  const listeners = new Set();
  let jobs = [];
  let task = null;
  let running = null;
  let cancelled = false;

  // 上次运行留下的记录：已完成的照旧展示；排队中和「进程被杀时正在跑」的重新排队，
  // 重启后接着装——这正是落盘的意义，否则排好的几款一重启就白排了。
  try {
    const saved = loadList(HISTORY, "installs");
    if (Array.isArray(saved)) {
      jobs = saved
        .filter((item) => item && item.id && item.titleId)
        .map((item) => {
          if (item.phase === "done") return { ...item, error: "" };
          if (item.phase === "queued" || LIVE.includes(item.phase)) {
            // 进度字段清零：上次的百分比属于上一次运行，留着会显示一个停住的进度条。
            return {
              ...item,
              phase: "queued",
              step: 0,
              received: 0,
              bytes: 0,
              fraction: 0,
              speed: 0,
              eta: 0,
              error: "",
              errorCode: "",
              finishedAt: 0,
            };
          }
          return { ...item, phase: "cancelled", error: item.error || "" };
        });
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
      saveList(HISTORY, "installs", recordsOf(jobs));
    } catch (error) {
      console.log(`[nas] install history not saved: ${error.message}`);
    }
  };

  const patch = (id, fields) => {
    jobs = jobs.map((job) => (job.id === id ? { ...job, ...fields } : job));
    emit();
  };

  // 速率估计。原生侧的进度是 250ms 轮询出来的，相邻两次回调的间隔并不均匀，
  // 直接拿差值算速度会让数字疯狂跳动，所以按 0.4 秒采样一次再做指数滑动平均。
  const meter = { at: 0, bytes: 0, speed: 0 };
  const resetMeter = () => {
    meter.at = 0;
    meter.bytes = 0;
    meter.speed = 0;
  };
  const sampleSpeed = (bytes) => {
    const now = Date.now();
    if (!meter.at) {
      meter.at = now;
      meter.bytes = bytes;
      return 0;
    }
    const dt = (now - meter.at) / 1000;
    if (dt < 0.4) return meter.speed;
    const instant = Math.max(0, bytes - meter.bytes) / dt;
    // 0.6 旧 + 0.4 新：跟得上速度变化，又不至于每 0.4 秒翻一次脸。
    meter.speed = meter.speed > 0 ? meter.speed * 0.6 + instant * 0.4 : instant;
    meter.at = now;
    meter.bytes = bytes;
    return meter.speed;
  };

  // 一次写完进度 / 速度 / 剩余时间。position 是「跨全部包」的字节位置，
  // 与 fraction 用的是同一套坐标，所以剩余量直接是 totalBytes - position。
  const reportProgress = (id, position, totalBytes, fields) => {
    const speed = sampleSpeed(position);
    const remain = Math.max(0, totalBytes - position);
    patch(id, {
      ...fields,
      fraction: totalBytes ? Math.min(1, position / totalBytes) : 0,
      speed,
      eta: speed > 0 ? remain / speed : 0,
    });
  };

  // 把 NAS 的地址交给主机安装服务，由它自己取流。包不落到任何盘上，所以：
  //   - 不占一份临时空间（先下载再安装要两份，100GB 的游戏就是 200GB）
  //   - 也不存在「临时包放哪块盘」的问题——M.2 上的包主机不读（0x80B21106），
  //     但 URL 它是自己取到内部暂存区再装的，那块盘能不能当安装来源就无所谓了。
  async function installFromURL(ctx, release, index, baseBytes) {
    const size = Number(release.size_bytes) || 0;
    // 主机一边取一边装，速度要从头量。
    resetMeter();
    patch(ctx.id, {
      phase: "installing",
      step: index + 1,
      file: release.url,
      received: 0,
      bytes: size,
      fraction: ctx.totalBytes ? baseBytes / ctx.totalBytes : 0,
      speed: 0,
      eta: 0,
    });

    const install = Packages.install({ path: release.url, name: release.title || ctx.title });
    task = install;
    install.subscribe((progress) => {
      const written = Number(progress.written) || 0;
      const total = Number(progress.total) || size;
      // written 是主机已经取到的字节，与进度条的坐标一致。
      const position = baseBytes + (total ? (written / total) * size : 0);
      reportProgress(ctx.id, position, ctx.totalBytes, { received: written, bytes: total });
    });
    await install.done;
    task = null;
    return size;
  }

  // ctx 是本次运行的不变量（总字节、标题），与 jobs 数组里的可变更新解耦：
  // patch() 会替换数组里的对象，直接读 job 字段会读到旧值。
  async function installOne(ctx, release, index, baseBytes) {
    return installFromURL(ctx, release, index, baseBytes);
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
    // job.root 是排进队列时用户选的盘，留着给界面显示；它不影响安装写到哪。
    const root = pickRoot(job.root);
    patch(job.id, {
      root,
      totalBytes,
      totalSteps: items.length,
      bytes: totalBytes,
      sizeBytes: totalBytes,
    });

    const ctx = { id: job.id, totalBytes, titleId, title: job.title };
    let doneBytes = 0;
    for (let index = 0; index < items.length; index++) {
      if (cancelled) throw failure("cancelled", "cancelled");
      doneBytes += await installOne(ctx, items[index], index, doneBytes);
      patch(job.id, { totalBytes, fraction: totalBytes ? doneBytes / totalBytes : 1 });
    }

    patch(job.id, { phase: "done", fraction: 1, received: totalBytes, bytes: totalBytes, speed: 0, eta: 0, finishedAt: Date.now() });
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
        patch(next.id, { phase: "cancelled", error: "", errorCode: "", speed: 0, eta: 0, finishedAt: Date.now() });
      } else {
        const message = error?.message || String(error);
        // 完整串（含路径和错误码）留给日志，界面上只显示原因。
        console.log(`[nas] ${next.titleId} 安装失败: ${message}`);
        patch(next.id, {
          phase: "error",
          error: reasonOf(message),
          errorCode: code,
          speed: 0,
          eta: 0,
          finishedAt: Date.now(),
        });
      }
      persist();
    } finally {
      running = null;
      task = null;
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
    /** 还没跑完的标题。安装过程中本体目录可能还没建出来，清扫残留时要绕开这些。 */
    pendingTitleIds() {
      return jobs.filter((job) => !FINISHED.includes(job.phase)).map((job) => job.titleId);
    },
    /** @param {{nas?: {server?: string, titleId?: string}}} game @param {string} [root] 用户选的盘 */
    start(game, root = "") {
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
        root,
        file: "",
        error: "",
        errorCode: "",
        startedAt: Date.now(),
        finishedAt: 0,
        game,
      };
      jobs = [job, ...jobs];
      emit();
      // 立刻落盘：排上队就崩溃的话，重启后这一款还在队列里。
      persist();
      void pump();
      return Promise.resolve(job.id);
    },
    /** 把上次没装完的接着装。由应用启动时调用一次。 */
    resume() {
      if (Platform.OS !== "ps5") return;
      if (!jobs.some((job) => job.phase === "queued")) return;
      void pump();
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
      // 主机一旦开始装就停不下来：断开连接只是让我们失去进度，它照样把包装完。
      // 这时更不能删 pkg——主机正在读这个文件。所以安装阶段不接受取消，让它装完自己收尾。
      if (job.phase === "installing") return;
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
      // 重试要落在原来那块盘上，否则用户选过的盘会被悄悄改回内置。
      void this.start(job.game, job.root);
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

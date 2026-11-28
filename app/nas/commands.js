// 网页端点了「安装到 PS5」之后，命令挂在服务端，等这里来取。
//
// 为什么要反过来拉：破解后的 PS5 不在局域网监听任何端口（payload loader 绑在
// 127.0.0.1:9021），服务端没有任何办法把安装请求推进来。所以由应用定期问一句
// 「有我的活吗」，拿到就交给现有安装队列（下载 → 安装），再把进度回报过去。
//
// 一次只处理一条：主机安装服务本身是串行的，并发只会让进度互相打架。

import { Http } from "@ps5-react/core";
import { games } from "../state/catalog.js";
import { serverURL } from "./api.js";
import { installQueue } from "./queue.js";

var POLL_MS = 5000;
var LIVE = ["preparing", "downloading", "installing"];

var timer = null;
var inFlight = false;
var active = null; // { commandId, taskId, titleId }
var unsubscribe = null;
var lastSent = "";

async function call(server, path, options) {
  return Http.request(serverURL(server) + path, { maxBytes: 64 * 1024, ...options });
}

/** 回报一次进度。phase: downloading | installing | done | error */
async function report(server, phase, step, error) {
  if (!active) return;
  const key = phase + ":" + step + ":" + (error || "");
  if (key === lastSent) return;
  lastSent = key;
  try {
    await call(server, "/api/v1/install/report", {
      method: "POST",
      body: JSON.stringify({
        task_id: active.taskId,
        command_id: active.commandId,
        report: { phase, step, error: error || "" },
      }),
    });
  } catch (error2) {
    // 回报失败不影响安装本身：任务在主机上继续跑，界面只是看不到进度。
    console.log(`[nas] 安装进度回报失败: ${error2?.message || error2}`);
  }
}

/** 把安装队列的状态翻译成服务端能理解的两三个字段。 */
function watchInstall(server) {
  const titleId = active?.titleId;
  if (!titleId) return;
  unsubscribe = installQueue.subscribe((jobs) => {
    if (!active) return;
    const job = jobs.find((item) => item.titleId === titleId);
    if (!job) return;

    if (job.phase === "done") {
      void report(server, "done", job.step || 0);
      finish();
      return;
    }
    if (job.phase === "error" || job.phase === "cancelled") {
      void report(server, "error", job.step || 0, job.error || "已取消");
      finish();
      return;
    }
    if (LIVE.includes(job.phase)) {
      void report(server, job.phase === "downloading" ? "downloading" : "installing", job.step || 0);
    }
    // queued：前面还有别的任务在装，什么都不报，服务端继续显示「等待接收」。
  });
}

function finish() {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
  active = null;
  lastSent = "";
}

/** 取到命令后按 TitleID 在清单里找游戏。清单没加载完就等下一轮。 */
function gameFor(titleId) {
  return games.find((item) => item?.nas?.titleId === titleId) || null;
}

async function poll(server) {
  if (inFlight || active || !server) return;
  inFlight = true;
  try {
    const response = await call(server, "/api/overdrive/commands");
    if (!response.ok) return;
    const body = await response.json();
    const command = body?.command;
    if (!command?.title_id) return;

    const game = gameFor(command.title_id);
    if (!game) {
      // 清单里没有这款（刚被删掉 / 还没刷新）：直接告诉服务端失败，别让网页一直等。
      active = { commandId: command.id, taskId: command.task_id, titleId: command.title_id };
      await report(server, "error", 0, "主机端清单里没有这款游戏，请先刷新商店");
      finish();
      return;
    }

    active = { commandId: command.id, taskId: command.task_id, titleId: command.title_id };
    lastSent = "";
    watchInstall(server);
    try {
      await installQueue.start(game);
    } catch (error2) {
      // 队列拒绝（不是 PS5、空间不足等）：告诉服务端失败，别让网页一直转圈。
      await report(server, "error", 0, error2?.message || "无法开始安装");
      finish();
    }
  } catch (error) {
    console.log(`[nas] 领取安装命令失败: ${error?.message || error}`);
  } finally {
    inFlight = false;
  }
}

/**
 * 开始轮询。传入当前连接的服务器；返回停止函数，供 useEffect 清理。
 * server 为空（还没连上 NAS）时什么也不做。
 */
export function startCommandPolling(server) {
  stopCommandPolling();
  if (!server) return () => {};
  const tick = () => void poll(server);
  timer = setInterval(tick, POLL_MS);
  // 打开应用时立刻问一次，别让用户干等 5 秒。
  tick();
  return stopCommandPolling;
}

export function stopCommandPolling() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  finish();
}

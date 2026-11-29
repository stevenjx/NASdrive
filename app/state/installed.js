// 已安装游戏：这台主机上真正装着的 TitleID。
//
// 数据只来自主机自己的目录（/user/app 等），不读 ps5-manager 的库，所以断网也能用；
// 名字和封面再回库里去补。卸载走 Packages.uninstall —— 它让 payload 调
// sceAppInstUtilAppUnInstall，由主机的安装服务删文件并同步自己的数据库；
// 直接删目录会留下首页一个点不开的图标。
import { useEffect, useState } from 'react';
import { FileSystem, Packages, Platform } from '@ps5-react/core';
import { toSimplified } from '../i18n/tradsimp.js';
import { installQueue } from '../nas/queue.js';
import { titleFromSfo } from './sfo.js';

const DESKTOP = Platform.OS === 'desktop';
// 桌面上没有 /user，把同一套目录结构放进 app 沙箱，预览里也能把整个流程走完。
const BASE = DESKTOP ? `${FileSystem.dataDir}/installed` : '/user';
const KINDS = ['app', 'appmeta', 'patch', 'addcont'];
// 启动清扫的范围。只扫补丁和 DLC：它们体积最大，而且一定是本体的同卷兄弟目录。
// appmeta 故意不扫——它只有几 MB，收益可以忽略，而各卷（M.2 / USB）的 appmeta
// 归属没有可靠文档，删错会让首页图标失去名字。真删不动留给下次卸载。
const SWEPT = ['patch', 'addcont'];

const TITLE_ID = /^[A-Z]{4}\d{5}$/;

let state = { titles: [], ids: new Set(), scanned: false, error: '' };
const listeners = new Set();

function publish(next) {
  state = next;
  for (const listener of listeners) listener();
}

/**
 * 所有可能装着游戏的卷。
 *
 * 游戏不一定在内置盘上：主机「设置 → 存储 → 保存位置」选 M.2 时，它会装到
 * /mnt/ext1。只扫 /user 的话，装到 M.2 的游戏在界面里永远显示「安装」。
 *
 * 这里不猜路径：把内置和每个已挂载的扩展盘都列出来，谁那儿没目录就自然扫不到。
 */
function bases() {
  if (DESKTOP) {
    // 桌面上没有 /mnt/ext1。留一个可选的第二卷目录，预览里才能验「装在扩展盘上也能认出来」；
    // 上机时走下面那条真实分支，这段不会执行。
    const extra = `${FileSystem.dataDir}/installed-ext`;
    try {
      if (FileSystem.readDir(extra).length) return [BASE, extra];
    } catch {}
    return [BASE];
  }
  const list = [BASE];
  try {
    for (const mount of FileSystem.mounts()) {
      if (/^\/mnt\/(?:ext|usb)\d+$/.test(mount.path) && !list.includes(mount.path)) list.push(mount.path);
    }
  } catch {
    // 挂载读不到就只扫内置，与原来的行为一致。
  }
  return list;
}

/** 同一个 TitleID 在多个卷上都有目录时只取一个：重复的 key 会让列表渲染出重影。 */
function scan(kind) {
  const found = new Map();
  for (const base of bases()) {
    let entries;
    try {
      entries = FileSystem.readDir(`${base}/${kind}`);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory && TITLE_ID.test(entry.name) && !found.has(entry.name)) found.set(entry.name, base);
    }
  }
  return found;
}

function names(kind) {
  return [...scan(kind).keys()];
}

/** 读不到就当没有——缺文件在真机上很常见，不该让整次扫描停下来。 */
function readText(path) {
  try {
    return FileSystem.readFile(path);
  } catch {
    return '';
  }
}

/**
 * 主机自己记着标题名，只是放法不止一种：PS5 在 param.json 里给首页显示的名字，PS4 只有二进制
 * 的 param.sfo。目录也有两处——appmeta 是安装服务生成的，而 ShadowMount 注册的目录挂载标题
 * 未必有，它的 sce_sys 就在本体目录里。四处都找一遍，库里的名字优先于这里（见 nameOf）。
 */
function hostName(titleId, base) {
  for (const dir of [`${base}/appmeta/${titleId}`, `${base}/app/${titleId}/sce_sys`]) {
    const json = readText(`${dir}/param.json`);
    if (json) {
      try {
        const name = JSON.parse(json).titleName;
        if (typeof name === 'string' && name.trim()) return toSimplified(name.trim());
      } catch {}
    }
    const sfo = titleFromSfo(readText(`${dir}/param.sfo`));
    if (sfo) return toSimplified(sfo);
  }
  return '';
}

/**
 * 目录的真实占用。
 *
 * readDir 的每个 entry 自带 size，所以一次遍历就够了，不必再 stat 一遍。
 * 上限用来兜底：个别游戏有几万个文件，真机上遍历太久会让已安装页迟迟不出数，
 * 超出预算就先给出已累计的值——显示得略小，好过转圈。
 */
const SCAN_BUDGET = 20000;

function sizeOf(path, budget) {
  let entries;
  try {
    entries = FileSystem.readDir(path);
  } catch {
    return 0;
  }
  budget.left -= entries.length;
  let total = 0;
  for (const entry of entries) {
    if (budget.left <= 0) break;
    total += entry.isDirectory ? sizeOf(`${path}/${entry.name}`, budget) : entry.size || 0;
  }
  return total;
}

export function scanInstalled() {
  const apps = scan('app');
  const patches = scan('patch');
  const extras = scan('addcont');
  const titles = [...apps.entries()].map(([titleId, base]) => {
    const path = `${base}/app/${titleId}`;
    return {
      titleId,
      path,
      name: hostName(titleId, base),
      size: sizeOf(path, { left: SCAN_BUDGET }),
      patched: patches.has(titleId),
      dlc: extras.has(titleId),
    };
  });
  titles.sort((a, b) => a.titleId.localeCompare(b.titleId));
  publish({ titles, ids: new Set(titles.map((title) => title.titleId)), scanned: true, error: '' });
  return titles;
}

export function refreshInstalled() {
  return scanInstalled();
}

/** 卸载。主机服务删完之后，把服务偶尔留下的空目录再扫一遍。 */
export async function uninstall(titleId, onProgress) {
  if (!DESKTOP) {
    const task = Packages.uninstall(titleId);
    if (onProgress) task.subscribe((snapshot) => onProgress(snapshot));
    await task.done;
  }
  for (const kind of KINDS) {
    for (const base of bases()) {
      const path = `${base}/${kind}/${titleId}`;
      try {
        if (FileSystem.exists(path)) await FileSystem.removeAsync(path);
      } catch (error) {
        // 服务已经删掉了就没什么可做的；真删不动要让调用方看见。
        if (FileSystem.exists(path)) throw error;
      }
    }
  }
  scanInstalled();
}

/**
 * 启动清扫：删掉卸载没收干净的残留。
 *
 * 卸载由主机的安装服务执行，中途断电或崩溃会留下「本体没了、补丁和 DLC 还在」的目录。
 * 这些目录不在 scanInstalled 的视野里（它只看 app），用户永远看不到也删不掉，
 * 而一个补丁往往几十 GB。
 *
 * 两条硬条件，缺一不可：
 *   - 本体目录还在就不动：那是正常安装的补丁 / DLC。判断是**跨卷**的——
 *     本体在 /user、补丁在 /mnt/ext1 也算装好了，不能因为只看内置就把它删掉
 *   - 队列里没跑完的标题不动：安装过程中本体目录还没建出来，这时删掉会把安装弄坏
 *
 * 只扫已挂载的卷：盘拔了就扫不到，也就不会去动它。失败只记日志——清残留是顺手做的事，
 * 不该在启动时把界面卡住或报错。
 */
export async function sweepLeftovers() {
  const installed = new Set(names('app'));
  const busy = new Set(installQueue.pendingTitleIds());
  const removed = [];
  for (const kind of SWEPT) {
    // 补丁和 DLC 可能在另一个卷上：本体在 /user、补丁在 /mnt/ext1 这种情况是真会发生的。
    for (const [titleId, base] of scan(kind)) {
      if (installed.has(titleId) || busy.has(titleId)) continue;
      const path = `${base}/${kind}/${titleId}`;
      try {
        await FileSystem.removeAsync(path);
        removed.push(`${kind}/${titleId}`);
      } catch (error) {
        console.log(`nasdrive: leftover ${path} not removed: ${error.message}`);
      }
    }
  }
  if (removed.length) {
    console.log(`nasdrive: removed ${removed.length} leftover(s): ${removed.join(', ')}`);
    scanInstalled();
  }
  return removed;
}

export function useInstalled() {
  const [, bump] = useState(0);
  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, []);
  useEffect(() => {
    if (!state.scanned) scanInstalled();
  }, []);
  return state;
}

/**
 * 队列里出现「刚装完」的那一款时重扫一次主机目录。
 *
 * 为什么是这里而不是安装队列里：队列的 done 只说明安装服务接受了包，不能说明
 * 主机上还有个能启动的游戏（卸载后那条历史还在）。已安装标记的唯一依据必须是
 * 主机自己的目录，所以装完之后主动重扫一次，让标记跟着目录走。
 *
 * 依赖方向也只能是这样：installed → queue 是单向的，反过来做会成环，
 * 而 queue.js 在模块顶层就建了单例。
 */
export function watchInstalls() {
  let seen = new Set(installQueue.snapshot().filter((job) => job.phase === "done").map((job) => job.id));
  return installQueue.subscribe((jobs) => {
    const done = new Set(jobs.filter((job) => job.phase === "done").map((job) => job.id));
    let fresh = false;
    for (const id of done) {
      if (!seen.has(id)) fresh = true;
    }
    seen = done;
    if (fresh) scanInstalled();
  });
}

/** 卡片右下角的勾只需要「装没装」。 */
export function useInstalledIds() {
  return useInstalled().ids;
}

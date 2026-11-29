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

function names(kind) {
  try {
    return FileSystem.readDir(`${BASE}/${kind}`)
      .filter((entry) => entry.isDirectory && TITLE_ID.test(entry.name))
      .map((entry) => entry.name);
  } catch {
    return [];
  }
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
function hostName(titleId) {
  for (const base of [`${BASE}/appmeta/${titleId}`, `${BASE}/app/${titleId}/sce_sys`]) {
    const json = readText(`${base}/param.json`);
    if (json) {
      try {
        const name = JSON.parse(json).titleName;
        if (typeof name === 'string' && name.trim()) return toSimplified(name.trim());
      } catch {}
    }
    const sfo = titleFromSfo(readText(`${base}/param.sfo`));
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
  const apps = names('app');
  const patches = new Set(names('patch'));
  const extras = new Set(names('addcont'));
  const titles = apps.map((titleId) => {
    const path = `${BASE}/app/${titleId}`;
    return {
      titleId,
      path,
      name: hostName(titleId),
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
    const path = `${BASE}/${kind}/${titleId}`;
    try {
      if (FileSystem.exists(path)) await FileSystem.removeAsync(path);
    } catch (error) {
      // 服务已经删掉了就没什么可做的；真删不动要让调用方看见。
      if (FileSystem.exists(path)) throw error;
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
 *   - 本体目录还在就不动：那是正常安装的补丁 / DLC
 *   - 队列里没跑完的标题不动：安装过程中本体目录还没建出来，这时删掉会把安装弄坏
 *
 * 失败只记日志：清残留是顺手做的事，不该在启动时把界面卡住或报错。
 */
export async function sweepLeftovers() {
  const installed = new Set(names('app'));
  const busy = new Set(installQueue.pendingTitleIds());
  const removed = [];
  for (const kind of SWEPT) {
    for (const titleId of names(kind)) {
      if (installed.has(titleId) || busy.has(titleId)) continue;
      const path = `${BASE}/${kind}/${titleId}`;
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

/** 卡片右下角的勾只需要「装没装」。 */
export function useInstalledIds() {
  return useInstalled().ids;
}

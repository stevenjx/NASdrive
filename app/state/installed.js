// 已安装游戏：这台主机上真正装着的 TitleID。
//
// 数据只来自主机自己的目录（/user/app 等），不读 ps5-manager 的库，所以断网也能用；
// 名字和封面再回库里去补。卸载走 Packages.uninstall —— 它让 payload 调
// sceAppInstUtilAppUnInstall，由主机的安装服务删文件并同步自己的数据库；
// 直接删目录会留下首页一个点不开的图标。
import { useEffect, useState } from 'react';
import { FileSystem, Packages, Platform } from '@ps5-react/core';

const DESKTOP = Platform.OS === 'desktop';
// 桌面上没有 /user，把同一套目录结构放进 app 沙箱，预览里也能把整个流程走完。
const BASE = DESKTOP ? `${FileSystem.dataDir}/installed` : '/user';
const KINDS = ['app', 'appmeta', 'patch', 'addcont'];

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

/** 主机在 appmeta 的 param.json 里留着首页显示的名字，库里没有的标题靠它。 */
function hostName(titleId) {
  try {
    const name = JSON.parse(FileSystem.readFile(`${BASE}/appmeta/${titleId}/param.json`))?.titleName;
    if (typeof name === 'string' && name.trim()) return name.trim();
  } catch {}
  return '';
}

export function scanInstalled() {
  const apps = names('app');
  const patches = new Set(names('patch'));
  const extras = new Set(names('addcont'));
  const titles = apps.map((titleId) => ({
    titleId,
    name: hostName(titleId),
    patched: patches.has(titleId),
    dlc: extras.has(titleId),
  }));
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

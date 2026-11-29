// 主机存储与 ShadowMount 探活。
//
// 在线商店时代的下载队列已移除，这里只保留界面仍然需要的两件事：
// 选盘（内置 / USB）与判断 ShadowMount+ 是否在运行（Files 页用来提示）。

import { t } from '../i18n/core.js';
import { consoleRoots } from './roots.js';
import { createShadowMountProbe } from './shadowmount.js';
import { FileSystem, Http, Platform } from '@ps5-react/core';

  var shadowMountUp = Platform.OS === "ps5" ? createShadowMountProbe({ http: Http, now: Date.now }) : async () => true;

  function freeBytes(root) {
    try {
      return FileSystem.diskUsage(root).free;
    } catch {
      return null;
    }
  }

  function driveName(root) {
    if (root === "/data") return t("drives.internal");
    const mount = /^\/mnt\/(usb|ext)(\d+)$/.exec(root);
    if (!mount) return t("drives.thisDevice");
    return t(mount[1] === "usb" ? "drives.usb" : "drives.extended", { number: String(Number(mount[2]) + 1) });
  }

  function storageRoots() {
    if (Platform.OS !== "ps5") return [FileSystem.dataDir];
    return consoleRoots(() => FileSystem.mounts());
  }

  // 能放安装包的盘。
  //
  // 主机安装服务读不到 /mnt/ext* 上的包：同一款游戏放在 /data 能装，放在 M.2（/mnt/ext1）
  // 一律被拒——它能往 M.2 装，但不会从 M.2 读源文件。装完在系统设置里「移动到 M.2」是通的，
  // 所以选盘只列内置存储和 USB 盘，别让人选一块必然失败的盘。
  var EXTENDED = /^\/mnt\/ext\d+$/;
  function installRoots() {
    return storageRoots().filter((root) => !EXTENDED.test(root));
  }

export { driveName, freeBytes, installRoots, shadowMountUp, storageRoots };

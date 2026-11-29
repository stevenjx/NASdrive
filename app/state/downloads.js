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

  export { driveName, freeBytes, shadowMountUp, storageRoots };

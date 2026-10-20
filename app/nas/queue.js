// 安装队列的模块级单例 + React 订阅 hook。
//
// 单例保证：离开页面再回来进度还在；同一时间只跑一个任务；
// 顶栏徽标、首页「正在安装」滑轨、安装页看到的是同一份数据。

import { useEffect, useState } from "react";
import { createInstallQueue } from "./install.js";

export const installQueue = createInstallQueue();

export function useInstalls() {
  const [jobs, setJobs] = useState(() => installQueue.snapshot());
  useEffect(() => installQueue.subscribe(setJobs), []);
  return jobs;
}

// ../pub-game-store/native/state/size.js
// reconstructed from the esbuild bundle in eboot.bin

import { formatNumber2, t } from '../i18n/core.js';

  var plain = { maximumFractionDigits: 1, useGrouping: false };
  function formatSize(gb) {
    const mb = Math.round(gb * 1e3);
    return mb < 1e3 ? t("units.megabytes", { n: formatNumber2(mb, plain) }) : t("units.gigabytes", { n: formatNumber2(gb, plain) });
  }
  var formatBytes = (bytes) => formatSize(bytes / 1e9);

  // 速度固定用 MB/s：局域网 NAS 的量级就在几 MB 到一两百 MB 之间，
  // 换成 GB/s 只会多一位小数，看不出快慢。低于 0.1 显示 <0.1，免得在 0 和 0.1 之间跳。
  function formatSpeed(bytesPerSecond) {
    const mb = (Number(bytesPerSecond) || 0) / 1e6;
    if (!(mb > 0)) return "";
    const n = mb < 0.1 ? "<0.1" : formatNumber2(mb, plain);
    return t("units.speed", { n });
  }

  // 剩余时间按量级换单位：秒 → 分钟 → 小时+分钟。
  // 先四舍五入到分钟再拆分，否则会出现「1 小时 60 分钟」这种。
  function formatDuration(seconds) {
    const total = Math.round(Number(seconds) || 0);
    if (total <= 0) return "";
    if (total < 60) return t("time.seconds", { n: total });
    const minutes = Math.round(total / 60);
    if (minutes < 60) return t("time.minutes", { n: minutes });
    return t("time.hoursMinutes", { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  }

export { formatBytes, formatDuration, formatSize, formatSpeed };

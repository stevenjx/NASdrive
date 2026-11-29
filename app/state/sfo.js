// 读 param.sfo，只为了拿到标题名。
//
// PS5 的标题在 appmeta 里有 param.json（文本），PS4 的只有二进制 SFO。而运行时的 readFile
// 只给文本：底层按 UTF-8 解码，非法字节逐个变成 U+FFFD。SFO 的头部和整数项里全是这种字节，
// 所以直接按字符下标算偏移会错位——偏移字段的低字节一旦 >= 0x80 就已经丢了。
//
// 好在「一个非法字节 → 一个 U+FFFD」，且每个合法序列也按原字节数还原，于是把 U+FFFD 记成
// 一个未知字节、其余按 UTF-8 重新编码，长度就和原文件一致，下标一一对应。能完整读出来的是
// 表项数、键表（纯 ASCII）、以及每项的类型和长度；丢掉的只有各处的低字节。
//
// 定位标题就靠这些：数据表的起点 = 键表末尾，表项里给出标题的长度，于是「在 dataStart+offset
// 处正好有一段这么长、可打印、以 NUL 结尾的文本」同时验证了偏移和内容。偏移低字节丢了就
// 在 256 个候选里挑，能同时满足长度和可打印的通常只有一个；挑不出来就返回空串，让调用方
// 退回显示 TitleID——宁可显示 ID，也不要显示错名字。

var UNKNOWN = -1;
var REPLACEMENT = 0xfffd;

/** 字符串 → 字节数组；U+FFFD 记成 UNKNOWN，其余按 UTF-8 重新编码。 */
function toBytes(text) {
  const out = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp === REPLACEMENT) {
      out.push(UNKNOWN);
    } else if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  return out;
}

function u32(bytes, at) {
  const a = bytes[at], b = bytes[at + 1], c = bytes[at + 2], d = bytes[at + 3];
  if (a === undefined || b === undefined || c === undefined || d === undefined) return UNKNOWN;
  if (a === UNKNOWN || b === UNKNOWN || c === UNKNOWN || d === UNKNOWN) return UNKNOWN;
  return (a | (b << 8) | (c << 16) | (d << 24)) >>> 0;
}

/** UTF-8 解码；碰到控制字符或已经丢掉的字节就返回空串——那种位置本来就读不准。 */
function decodeUtf8(bytes, from, to) {
  let out = "";
  let at = from;
  while (at < to) {
    const lead = bytes[at];
    if (lead === UNKNOWN || lead < 0x20) return "";
    if (lead < 0x80) {
      out += String.fromCharCode(lead);
      at += 1;
      continue;
    }
    let extra;
    let cp;
    if (lead <= 0xdf) { extra = 1; cp = lead & 0x1f; }
    else if (lead <= 0xef) { extra = 2; cp = lead & 0x0f; }
    else if (lead <= 0xf4) { extra = 3; cp = lead & 0x07; }
    else return "";
    if (at + extra >= to) return "";
    for (let i = 1; i <= extra; i++) {
      const next = bytes[at + i];
      if (next === UNKNOWN || (next & 0xc0) !== 0x80) return "";
      cp = (cp << 6) | (next & 0x3f);
    }
    if (cp < 0x20 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return "";
    at += extra + 1;
    if (cp > 0xffff) {
      const low = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (low >> 10), 0xdc00 + (low & 0x3ff));
    } else {
      out += String.fromCharCode(cp);
    }
  }
  return out;
}

/** at 处那段以 NUL 结尾的文本；长度对不上或中间有丢掉的字节就返回空串。 */
function stringAt(bytes, at, wanted) {
  let end = at;
  while (end < bytes.length && bytes[end] !== 0) {
    if (bytes[end] === UNKNOWN) return "";
    end += 1;
  }
  if (end >= bytes.length) return "";
  const length = end - at;
  if (wanted !== undefined && length !== wanted) return "";
  if (wanted === undefined && (length < 2 || length > 1024)) return "";
  return decodeUtf8(bytes, at, end);
}

/** 键表：从 at 起连续读 count 个 NUL 结尾的可打印 ASCII 串。 */
function readKeys(bytes, at, count) {
  const keys = [];
  let cursor = at;
  for (let i = 0; i < count; i++) {
    let end = cursor;
    while (end < bytes.length && bytes[end] !== 0 && bytes[end] !== UNKNOWN) end += 1;
    if (end >= bytes.length || bytes[end] !== 0 || end === cursor) return null;
    let key = "";
    for (let p = cursor; p < end; p++) {
      if (bytes[p] < 0x21 || bytes[p] > 0x7e) return null;
      key += String.fromCharCode(bytes[p]);
    }
    keys.push(key);
    cursor = end + 1;
  }
  return { keys, end: cursor };
}

/**
 * 表项里的偏移。低字节丢了就把 256 种可能全给出来——偏移都很小，高三个字节通常还在。
 */
function offsetCandidates(bytes, at) {
  const exact = u32(bytes, at);
  if (exact !== UNKNOWN) return [exact];
  const b1 = bytes[at + 1], b2 = bytes[at + 2], b3 = bytes[at + 3];
  if (b1 === undefined || b2 === undefined || b3 === undefined) return null;
  if (b1 === UNKNOWN || b2 === UNKNOWN || b3 === UNKNOWN) return null;
  const high = (b1 | (b2 << 8) | (b3 << 16)) << 8;
  const out = [];
  for (let low = 0; low < 256; low++) out.push(high + low);
  return out;
}

/**
 * 数据表起点。规范上它紧接键表，所以表头的 data_table_start 读不出来时用键表末尾；
 * 高字节还在的话可以顺手确认一下键表末尾确实落在同一个 256 区间里。
 */
function dataStarts(bytes, keyEnd) {
  const declared = u32(bytes, 12);
  if (declared !== UNKNOWN) return [declared];
  const b1 = bytes[13], b2 = bytes[14], b3 = bytes[15];
  if (b1 === undefined || b2 === undefined || b3 === undefined) return [keyEnd];
  if (b1 === UNKNOWN || b2 === UNKNOWN || b3 === UNKNOWN) return [keyEnd];
  const high = (b1 | (b2 << 8) | (b3 << 16)) << 8;
  if (keyEnd >= high && keyEnd <= high + 255) return [keyEnd];
  return [keyEnd, keyEnd + 1, keyEnd + 2, keyEnd + 3];
}

/**
 * 在所有候选位置上找那段文本；找出不止一种就放弃。
 *
 * length 未知（名字长到 len 的低字节 >= 0x80）时，只要位置是唯一确定的，那段 run 自己的
 * 长度就是它的长度，不必再校验——位置唯一时读到的必然就是这一项的 data。
 */
function textOf(bytes, starts, offsets, length) {
  const loose = length === UNKNOWN && starts.length === 1 && offsets.length === 1;
  const hits = [];
  for (const start of starts) {
    for (const offset of offsets) {
      const at = start + offset;
      if (at >= bytes.length) continue;
      // len 含结尾的 NUL；个别写入工具不算它，所以两种长度都试。
      const text = loose
        ? stringAt(bytes, at, undefined)
        : stringAt(bytes, at, length - 1) || stringAt(bytes, at, length);
      if (!text) continue;
      // 串不该紧跟在可打印字节后面；这条用来在同长候选里挑更可信的那个。
      const before = at === start ? 0 : bytes[at - 1];
      hits.push({ text, clean: before === UNKNOWN || before < 0x20 });
    }
  }
  const unique = new Set(hits.map((hit) => hit.text));
  if (unique.size === 1) return [...unique][0];
  const clean = new Set(hits.filter((hit) => hit.clean).map((hit) => hit.text));
  return clean.size === 1 ? [...clean][0] : "";
}

/** 标题名：优先 TITLE，没有就用本地化的 TITLE_2；结构不对返回空串。 */
export function titleFromSfo(text) {
  if (!text || text.length < 32) return "";
  if (text.charCodeAt(0) !== 0 || text.charCodeAt(1) !== 0x50 || text.charCodeAt(2) !== 0x53 || text.charCodeAt(3) !== 0x46) {
    return "";
  }
  const bytes = toBytes(text);
  const entries = u32(bytes, 16);
  if (entries <= 0 || entries > 256) return "";
  const table = readKeys(bytes, 20 + 16 * entries, entries);
  if (!table) return "";
  const starts = dataStarts(bytes, table.end);
  let title = "";
  let localised = "";
  for (let i = 0; i < entries; i++) {
    const key = table.keys[i];
    if (key !== "TITLE" && key !== "TITLE_2") continue;
    const length = u32(bytes, 20 + 16 * i + 4);
    const offsets = offsetCandidates(bytes, 20 + 16 * i + 12);
    if (length !== UNKNOWN && (length < 2 || length > 1024)) continue;
    if (!offsets) continue;
    const value = textOf(bytes, starts, offsets, length);
    if (key === "TITLE") title = value;
    else localised = value;
  }
  return title || localised;
}

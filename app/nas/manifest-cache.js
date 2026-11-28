// 清单落盘：ETag 只有配上本地那份才有意义。
//
// 服务端说"没变"（304）时，客户端必须有一份能直接用的清单，否则省下的那几 MB
// 还得再下一遍，缓存就成了纯开销。
//
// 两个文件分开存：
//   manifest.json  服务端原始响应体，逐字节保存（不解析、不重排，写盘最省事）
//   manifest.meta  这份属于哪台服务器 + 它的 ETag
//
// 按 host:port 区分：换一台服务器时旧缓存自动失效，不会把 A 的库当成 B 的显示出来。

import { FileSystem } from "@ps5-react/core";
import { isRecord, readJSON } from "../state/read-json.js";

var DIR = `${FileSystem.dataDir}/nasdrive`;
var BODY = `${DIR}/manifest.json`;
var META = `${DIR}/manifest.meta`;

var log = (message) => console.log(`nasdrive: manifest cache: ${message}`);

/** 同一台服务器才算同一份缓存。 */
export function keyOf(server) {
  return `${server.host}:${server.port}`;
}

var isMeta = (value) =>
  isRecord(value) && typeof value.key === "string" && typeof value.etag === "string" && value.etag.length > 0;

/**
 * 读出这台服务器缓存的清单。
 *
 * 返回 { etag, payload }；没有缓存、缓存属于别的服务器、或内容坏了都返回 null。
 * 返回 null 时不带 If-None-Match，走一次普通请求。
 */
export function read(server) {
  var meta = readJSON(FileSystem, META, null, isMeta, log);
  if (!meta || meta.key !== keyOf(server)) return null;
  var text;
  try {
    if (!FileSystem.exists(BODY)) return null;
    text = FileSystem.readFile(BODY);
  } catch (error) {
    log(`body not read: ${error.message}`);
    return null;
  }
  var payload;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    log(`body unreadable (${error.message}); ignoring the cached copy`);
    return null;
  }
  if (!isRecord(payload)) return null;
  return { etag: meta.etag, payload };
}

/**
 * 把新清单和它的 ETag 存下来，供下次启动比对。
 *
 * 顺序不能反：先落 body 再落 meta。meta 是"这份 body 的校验值"，
 * 若先写 meta，中途失败会留下一份声称是新版、内容却是旧版的 body，
 * 下次 304 就会把过期清单当最新的用。两个文件各自 tmp + rename，各自原子。
 */
export function write(server, etag, payload) {
  if (!etag) return; // 服务端没给校验值，存下来也用不上。
  try {
    FileSystem.mkdir(DIR, { recursive: true });
    FileSystem.writeFile(`${BODY}.tmp`, JSON.stringify(payload));
    FileSystem.rename(`${BODY}.tmp`, BODY);
    FileSystem.writeFile(`${META}.tmp`, JSON.stringify({ key: keyOf(server), etag }));
    FileSystem.rename(`${META}.tmp`, META);
  } catch (error) {
    // 缓存失败不影响使用：下次照样整份下载。
    log(`not saved: ${error.message}`);
  }
}

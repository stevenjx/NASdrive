// 搜索匹配：对当前 NAS 库做大小写与变音符号无关的子串匹配。
//
// 每次查询都基于当前库计算，因此清单刷新后不需要重建索引。

import { games } from '../state/catalog.js';

  var fold = (text) => String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function searchGames(query) {
    const needle = fold(query.trim());
    if (!needle) return games;
    return games.filter((game) => fold(`${game.title} ${game.developer} ${game.publisher} ${game.id}`).includes(needle));
  }

export { searchGames };

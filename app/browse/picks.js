// 首页推荐位的手选名单（PS5 TitleID）。
//
// 名单本身沿用旧商店的编辑结果：这些 TitleID 在 NAS 库里同样成立，
// 不在库里的 ID 会被自然跳过，不会留下空位。

var FAMOUS = [
  "PPSA31246", "PPSA01500", "PPSA23226", "PPSA04609", "PPSA22327", "PPSA01474", "PPSA08330", "PPSA34015",
  "PPSA17221", "PPSA04029", "PPSA36458", "PPSA02530", "PPSA01467", "PPSA03016", "PPSA01417", "PPSA28180",
  "PPSA03396", "PPSA15508", "PPSA11386", "PPSA17168", "PPSA01903", "PPSA17597", "PPSA13427", "PPSA17905",
  "PPSA03671", "PPSA02225", "PPSA26344", "PPSA21567", "PPSA01285", "PPSA01342", "PPSA01968", "PPSA02015",
  "PPSA01317", "PPSA05389", "PPSA13197", "PPSA30528", "PPSA04264", "PPSA01593", "PPSA14002", "PPSA07411",
  "PPSA01556", "PPSA24191", "PPSA02632", "PPSA10595", "PPSA07570", "PPSA02343", "PPSA08560", "PPSA10621",
  "PPSA02572", "PPSA03845", "PPSA08709", "PPSA15304", "PPSA07783", "PPSA07230", "PPSA20560", "PPSA26786",
  "PPSA21704", "PPSA17599", "PPSA02433", "PPSA01289", "PPSA19534", "PPSA20397"
];
var INDIE = [
  "PPSA12544", "PPSA06465", "PPSA03355", "PPSA36082", "PPSA15552", "CUSA11302", "CUSA20499", "PPSA02154",
  "PPSA13579", "PPSA22520", "PPSA07587", "PPSA09804", "PPSA08102", "PPSA07117", "PPSA09076", "PPSA21402",
  "PPSA16786", "PPSA08766"
];

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** 名单里确实存在于当前库的游戏，随机顺序。 */
function picked(games, ids) {
  const byId = new Map(games.map((game) => [game.id, game]));
  return shuffle(ids.map((id) => byId.get(id)).filter(Boolean));
}

function buildPopular(games, famous, indie) {
  const head = famous.slice(0, 6);
  const middle = indie.slice(0, 3);
  const chosen = new Set([...head, ...middle]);
  const rest = shuffle(games.filter((game) => !chosen.has(game) && game.art.cover)).slice(0, Math.max(0, 15 - chosen.size));
  return shuffle([...head, ...middle, ...rest]);
}

// 每次库版本变化只挑一次，保证同一屏里的各条滑轨看到一致的顺序。
var cache = { version: -1, popular: [] };

function ensure(games, version) {
  if (cache.version === version) return cache;
  cache = {
    version,
    popular: buildPopular(games, picked(games, FAMOUS), picked(games, INDIE)),
  };
  return cache;
}

export function popularFor(games, version) {
  return ensure(games, version).popular;
}

export { shuffle };

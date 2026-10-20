// 「为你推荐」滑轨：名作 + 独立游戏 + 库里其余有封面的游戏，每次打开重新洗牌。

import { jsx } from 'react/jsx-runtime';
import { memo, useMemo } from 'react';
import { GameRail } from './GameRail.jsx';
import { popularFor } from './picks.js';
import { useT } from '../i18n/index.js';
import { NO_FILTERS, useCatalogGames, useCatalogVersion } from '../state/catalog.js';
import { useNavActions } from '../state/nav.jsx';
import { useStoreActions } from '../state/store.jsx';
import { GameCard } from '../ui/GameCard.jsx';

  var WIDTH4 = 152;
  var PopularRail = (0, memo)(function PopularRail2() {
    const t2 = useT();
    const version = useCatalogVersion();
    const library = useCatalogGames();
    const popular = (0, useMemo)(() => popularFor(library, version), [library, version]);
    const { openGame, focusLater } = useNavActions();
    const { setFilters, setQuery, setSort } = useStoreActions();
    if (!popular.length) return null;
    const seeAll = () => {
      setFilters(NO_FILTERS);
      setQuery("");
      setSort("newest");
      focusLater("catalog:sort");
    };
    return /* @__PURE__ */ (0, jsx)(GameRail, { title: t2("browse.forYou"), onSeeAll: seeAll, seeAllKey: "popular:all", children: popular.map((game, index) => {
      const key = `popular:${game.id}`;
      return /* @__PURE__ */ (0, jsx)(
        GameCard,
        {
          game,
          width: WIDTH4,
          detailed: true,
          focusKey: key,
          rowEnd: index === popular.length - 1,
          onPress: () => openGame(game.id, key)
        },
        game.id
      );
    }) });
  });

export { PopularRail };

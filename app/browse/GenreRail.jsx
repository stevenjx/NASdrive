// 类型专区：每个类型抽 3 张封面做扇形卡片，点击即在下方网格筛选该类型。

import { jsx, jsxs } from 'react/jsx-runtime';
import { useMemo, useState } from 'react';
import { GenreCard } from './GenreCard.jsx';
import { useT } from '../i18n/index.js';
import { genres, useCatalogGames, useCatalogVersion } from '../state/catalog.js';
import { useStoreActions, useStoreState } from '../state/store.jsx';
import { SectionHeader } from '../ui/SectionHeader.jsx';
import { FocusScope, ScrollView, View } from '@ps5-react/core';

  function railOf(games) {
    const used = new Set();
    return genres
      .map((genre) => ({
        genre,
        matches: games
          .filter((game) => game.genres.includes(genre))
          .sort((a, b) => (b.metacritic ?? 0) - (a.metacritic ?? 0)),
      }))
      .filter(({ matches }) => matches.length >= 2)
      .sort((a, b) => b.matches.length - a.matches.length)
      .map(({ genre, matches }) => {
        const covers = [...matches.filter((game) => !used.has(game.id)), ...matches.filter((game) => used.has(game.id))].slice(0, 3);
        covers.forEach((game) => used.add(game.id));
        return { genre, count: matches.length, covers };
      });
  }
  function GenreRail() {
    const t2 = useT();
    const version = useCatalogVersion();
    const library = useCatalogGames();
    const rail = (0, useMemo)(() => railOf(library), [library, version]);
    const { filters } = useStoreState();
    const { toggleFilter } = useStoreActions();
    const [toggleGenre] = (0, useState)(() => (genre) => toggleFilter("genre", genre));
    if (!rail.length) return null;
    return /* @__PURE__ */ (0, jsxs)(View, { scrollAnchor: true, children: [
      /* @__PURE__ */ (0, jsx)(SectionHeader, { title: t2("browse.popularGenres") }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { position: "relative", marginHorizontal: -9, marginVertical: -30 }, children: [
        // A row scope, like GameRail: Left and Right stop at the rail's ends.
        /* @__PURE__ */ (0, jsx)(FocusScope, { row: true, children: /* @__PURE__ */ (0, jsx)(ScrollView, { style: [{ flexDirection: "row", gap: 18, paddingHorizontal: 9, paddingVertical: 30 }, { direction: "ltr" }], children: rail.map(
          ({ genre, count, covers }) => /* @__PURE__ */ (0, jsx)(
            GenreCard,
            {
              genre,
              count,
              covers,
              active: filters.genre.includes(genre),
              onToggle: toggleGenre
            },
            genre
          )
        ) }) }),
        /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, bottom: 0, right: 0, width: 96, backgroundGradient: { type: "linear", to: "right", stops: [{ color: "transparent", offset: 0 }, { color: "#000000", offset: 1 }] } } })
      ] })
    ] });
  }

export { GenreRail };

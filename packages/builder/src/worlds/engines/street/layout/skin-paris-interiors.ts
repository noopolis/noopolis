// What the Paris skin dresses its homes' interiors in, by housing typology:
// - Haussmann: warm honey oak parquet Point de Hongrie, black-and-white cabochon limestone hall, cream plaster tiles.
// - Faubourg: wide aged oak floorboards and terracotta tomettes, dark timber beams, off-white lime plaster.
// - Hotel particulier: Versailles oak parquet, checkered cream-and-slate stone vestibule, pale painted boiseries.
// - Post-Haussmann: light oak parquet, tiled entry hall, cream plaster and tiles.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

/** The finishes the Paris skin gives each Parisian residential typology, by its id. */
export const parisInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  haussmann: {
    floors: {
      living: "#b28352",
      bedroom: "#ba8c5c",
      attic: "#9f7850",
      kitchen: "#d6d1c6",
      wc: "#e5e1d7",
      bath: "#dcd8cd",
      hall: "#b28352",
    },
    planks: "#8c6239",
    hall: ["#e9e4d7", "#2c2c2b"],
    tiles: "#f2eee4",
    beams: "#7d5836",
  },
  faubourg: {
    floors: {
      living: "#8e6540",
      bedroom: "#966d48",
      attic: "#825d3c",
      kitchen: "#9c563b",
      wc: "#dcd6c8",
      bath: "#d4cec0",
      hall: "#9c563b",
    },
    planks: "#6b492c",
    hall: ["#e8e1d2", "#9c563b"],
    tiles: "#ece6d8",
    beams: "#4f3827",
  },
  "hotel-particulier": {
    floors: {
      living: "#9c6e42",
      bedroom: "#a5774b",
      attic: "#8e6642",
      kitchen: "#cfc8b8",
      wc: "#e2ddd0",
      bath: "#dad4c6",
      hall: "#9c6e42",
    },
    planks: "#78512d",
    hall: ["#e4ded0", "#55595c"],
    tiles: "#e8e2d3",
    beams: "#5c4028",
  },
  "post-haussmann": {
    floors: {
      living: "#a87c4f",
      bedroom: "#b08558",
      attic: "#9a734d",
      kitchen: "#d8d3c8",
      wc: "#e6e2d8",
      bath: "#dde0dc",
      hall: "#a87c4f",
    },
    planks: "#845d37",
    hall: ["#e4ded3", "#62686e"],
    tiles: "#eeeae0",
    beams: "#6b4e34",
  },
};

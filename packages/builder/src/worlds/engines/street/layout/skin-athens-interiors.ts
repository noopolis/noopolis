// Interior finishes for Classical Athens housing typologies (looks only):
// - oikos-courtyard: pebble-mosaic andron, sun-baked clay/limestone courtyard (aule), lime plaster and cedar beams.
// - ergasterion-house: packed clay workshop floor, terracotta hearth, warm mudbrick plaster and timber joists.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export const athensInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  "oikos-courtyard": {
    floors: {
      living: "#c9b595",
      bedroom: "#c2ab88",
      attic: "#b49b78",
      kitchen: "#a96e4b",
      wc: "#cfc6b4",
      bath: "#c7bfa8",
      hall: "#d6cab0",
    },
    planks: "#8b6948",
    hall: ["#dfd5bf", "#b5a78c"],
    tiles: "#e3dac6",
    beams: "#58402c",
  },
  "ergasterion-house": {
    floors: {
      living: "#b89f7b",
      bedroom: "#beaa88",
      attic: "#a68e6b",
      kitchen: "#9c6244",
      wc: "#c4baa6",
      bath: "#bdb39f",
      hall: "#c5b394",
    },
    planks: "#79593c",
    hall: ["#cbb899", "#a38d6e"],
    tiles: "#d9cfba",
    beams: "#503926",
  },
};

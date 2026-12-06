// What the Florence skin dresses its homes' interiors in, by typology: looks only, the rooms and
// their furniture are laid out the same whatever they wear.
// - A Renaissance palazzo: hand-made Impruneta cotto fiorentino terracotta floors, a chequered
//   Carrara marble and pietra serena androne hall, limewash plaster, and dark chestnut coffered beams.
// - A medieval casa-torre: aged cotto and pietra forte flagstones, warm limewash, and heavy timber beams.
// - A Florentine casa a schiera: warm cotto or cementine tiles, white lime plaster, timber joists,
//   and modest glazed kitchen/bath tiles.
// - A 19th-century Umbertine palazzina: warm chestnut parquet and cementine floors, pietra serena
//   and pale marble entrance hall, lime plaster, and chestnut joists.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

/** The finishes the Florence skin gives each of Florence's housing typologies, by its id. */
export const florenceInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  palazzo: {
    floors: {
      living: "#9e5b3f",
      bedroom: "#a86446",
      attic: "#8d5841",
      kitchen: "#b59b7c",
      wc: "#e4ddd0",
      bath: "#dbd6bb",
      hall: "#9e5b3f",
    },
    planks: "#7a442e",
    hall: ["#dbd6bb", "#737069"],
    tiles: "#ebe3d2",
    beams: "#4e3728",
  },
  "casa-torre": {
    floors: {
      living: "#7e6f5c",
      bedroom: "#8a6d4f",
      attic: "#74624c",
      kitchen: "#948570",
      wc: "#dcd6c8",
      bath: "#d3cdc0",
      hall: "#7e6f5c",
    },
    planks: "#5d4e3e",
    hall: ["#8a6d4f", "#615443"],
    tiles: "#e4dccb",
    beams: "#563e2c",
  },
  "casa-a-schiera": {
    floors: {
      living: "#a86446",
      bedroom: "#b27455",
      attic: "#995c41",
      kitchen: "#c9b89c",
      wc: "#dde0da",
      bath: "#d5dbd4",
      hall: "#a86446",
    },
    planks: "#824c34",
    hall: ["#c9b89c", "#a86446"],
    tiles: "#dde0da",
    beams: "#624834",
  },
  palazzina: {
    floors: {
      living: "#b07c54",
      bedroom: "#b98861",
      attic: "#a0724d",
      kitchen: "#c4b79e",
      wc: "#e2e4dd",
      bath: "#d8ded7",
      hall: "#a87954",
    },
    planks: "#7d5538",
    hall: ["#dbd6bb", "#737069"],
    tiles: "#e5e6df",
    beams: "#5a4231",
  },
};

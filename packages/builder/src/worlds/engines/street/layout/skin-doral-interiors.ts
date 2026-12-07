// Interior finishes for Miami Doral residential typologies: resort villa lodges and Florida Mediterranean residences.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export const doralInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  "resort-lodge": {
    floors: {
      living: "#dfd6c4",
      bedroom: "#c9a87c",
      attic: "#b89a72",
      kitchen: "#e6e0d4",
      wc: "#eeeae2",
      bath: "#e5e1d7",
      hall: "#dfd6c4",
    },
    planks: "#9e7e56",
    hall: ["#f2ede2", "#c8a968"],
    tiles: "#f4f0e8",
    beams: "#7a5b3c",
  },
  "florida-suburban": {
    floors: {
      living: "#d8cfc0",
      bedroom: "#c4a37a",
      attic: "#b59670",
      kitchen: "#e4dfd4",
      wc: "#ece8df",
      bath: "#e4e2da",
      hall: "#d8cfc0",
    },
    planks: "#9a7b55",
    hall: ["#eee9de", "#b89e78"],
    tiles: "#f2eee6",
    beams: "#7c6044",
  },
};

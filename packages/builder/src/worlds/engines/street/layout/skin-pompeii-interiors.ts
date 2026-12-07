// Interior finishes for Pompeii AD 79 housing typologies (looks only): opus signinum crushed-terracotta
// floors, black-and-white tesserae mosaic atria, Campanian lime plaster, and dark pine timber rafters.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export const pompeiiInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  "peristyle-domus": {
    floors: {
      living: "#b87a58",
      bedroom: "#c79b72",
      attic: "#9f6c4e",
      kitchen: "#9c8870",
      wc: "#c9bea6",
      bath: "#d2c8b4",
      hall: "#cfc5b1",
    },
    planks: "#7d5139",
    hall: ["#e2d9c6", "#3d3a3f"],
    tiles: "#dfd3ba",
    beams: "#563b28",
  },
  "atrium-domus": {
    floors: {
      living: "#a66348",
      bedroom: "#b98a64",
      attic: "#946248",
      kitchen: "#97836c",
      wc: "#c4b89f",
      bath: "#ccc2ac",
      hall: "#c9beaa",
    },
    planks: "#724934",
    hall: ["#ded4c0", "#454147"],
    tiles: "#d9ccb2",
    beams: "#5c402c",
  },
  "taberna-house": {
    floors: {
      living: "#9e6b4d",
      bedroom: "#ac7f5d",
      attic: "#8d5d43",
      kitchen: "#8f7c66",
      wc: "#bdb29b",
      bath: "#c2b8a3",
      hall: "#9c8a72",
    },
    planks: "#6a4732",
    hall: ["#b5a48b", "#8a7862"],
    tiles: "#d2c4a8",
    beams: "#5e432e",
  },
};

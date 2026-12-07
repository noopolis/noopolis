// Interior finishes for Imperial Rome (AD 320) housing typologies: aristocratic domus (opus signinum and
// travertine atrium paving, Pompeian ochre & terracotta floors, dark cedar beams) and Subura insulae
// (warm terracotta tiles, lime-washed walls, timber joists).
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export const romeInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  "roman-domus": {
    floors: {
      living: "#c99b72",
      bedroom: "#c2926b",
      attic: "#9f7554",
      kitchen: "#b48a68",
      wc: "#d8d0c0",
      bath: "#a6b8b4",
      hall: "#d9ccb4",
    },
    planks: "#7d5438",
    hall: ["#e6dfd0", "#b87a58"],
    tiles: "#e4d8c4",
    beams: "#563b28",
  },
  "roman-insula": {
    floors: {
      living: "#b27d58",
      bedroom: "#aa7754",
      attic: "#96694a",
      kitchen: "#a4866a",
      wc: "#d2cab8",
      bath: "#b5beb8",
      hall: "#a88464",
    },
    planks: "#6c4a34",
    hall: ["#c9b89e", "#a47a58"],
    tiles: "#dcd0bc",
    beams: "#4e3626",
  },
};

// What the New York skin dresses its homes' interiors in, by housing typology (cities/new-york/city.json).
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

/** The finishes the New York skin gives each of Manhattan's typologies, by its id. */
export const newYorkInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  "manhattan-brownstone": {
    floors: { living: "#b38457", bedroom: "#ba8d60", attic: "#9f744c", kitchen: "#d2cabe", wc: "#e2e0da", bath: "#d8dfdc", hall: "#a67950" },
    planks: "#7d5836", hall: ["#e4dcd0", "#9e5c45"], tiles: "#eceae4", beams: "#5e432c",
  },
  "manhattan-prewar": {
    floors: { living: "#c19a6b", bedroom: "#c7a376", kitchen: "#d6d0c4", wc: "#e5e4de", bath: "#dce3e0", hall: "#b89062" },
    planks: "#8c6943", hall: ["#e8e2d6", "#b5a998"], tiles: "#f0eee8", beams: "#6c5238",
  },
  "manhattan-tower": {
    floors: { living: "#cab392", bedroom: "#d0ba9a", kitchen: "#c8c6c0", wc: "#dde0e2", bath: "#d4dce0", hall: "#bfb3a0" },
    planks: "#9e8a6d", hall: ["#d6d4ce", "#9ea4aa"], tiles: "#e8eaec", beams: "#73787e",
  },
  "manhattan-midrise": {
    floors: { living: "#bc9368", bedroom: "#c49c72", kitchen: "#cec8bc", wc: "#e0e1dc", bath: "#d6dedb", hall: "#b28a60" },
    planks: "#8a6744", hall: ["#e0dad0", "#a89f92"], tiles: "#eaece8", beams: "#685038",
  },
};

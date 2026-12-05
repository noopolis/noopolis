// What the Amsterdam skin dresses its homes' interiors in, by the kind of home: looks only, the rooms and their
// furniture are laid out the same whatever they wear.
// - A canal house: wide oak planks, a hall of white and black marble, white tiles with their blue figures read from
//   afar as a cool white, dark oak beams, a stone-flagged kitchen.
// - A portiek flat: pine boards, a cream and terracotta tiled hall, cream kitchen tiles, linoleum in the kitchen.
// - An Amsterdam School flat: dark oak parquet, a hall in the style's orange brick tile and green glaze, green tiles.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import type { HomeType } from "./amsterdam-homes.ts";

const FINISHES: Readonly<Record<HomeType, InteriorFinish>> = {
  canal: {
    floors: { living: "#b3875c", bedroom: "#b99064", attic: "#a5825c", kitchen: "#c5beb0", wc: "#d9dcd6", bath: "#cfd6d2", hall: "#a77d55" },
    planks: "#7d5a3c", hall: ["#eeeae1", "#2e2c2b"], tiles: "#e9eef2", beams: "#5a4030",
  },
  portiek: {
    floors: { living: "#c39566", bedroom: "#c89c70", kitchen: "#c9c3a6", wc: "#d9d9d0", bath: "#d3d8d2", hall: "#b88c60" },
    planks: "#946d4a", hall: ["#e6dcc8", "#b0583f"], tiles: "#f1ede2", beams: "#6a4c36",
  },
  "amsterdam-school": {
    floors: { living: "#94603e", bedroom: "#a06d48", kitchen: "#c4b9a0", wc: "#d5dbd4", bath: "#cddbd2", hall: "#8a5a3a" },
    planks: "#6e4429", hall: ["#c98f5b", "#3e5a4c"], tiles: "#cfe0d6", beams: "#4a3426",
  },
};

/** The finish the Amsterdam skin gives a home of this kind. */
export const amsterdamInteriorFinish = (type: HomeType): InteriorFinish => FINISHES[type];

// Material palette and interior finishes for Pompeii AD 79 bespoke landmarks.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import type { AncientLook } from "./ancient-orders.ts";

export const POMPEII_LM = {
  travertine: "#d4cbb8",
  limestone: "#c8bea8",
  marble: "#e6dfd0",
  marbleShade: "#d0c7b5",
  tuff: "#9b8d78",
  tuffDark: "#7d705d",
  brick: "#b27053",
  brickDark: "#94573e",
  plaster: "#dfd3ba",
  ochre: "#d8b06c",
  pompeianRed: "#a64534",
  pompeianRedDark: "#7d3125",
  terracotta: "#a85c3c",
  terracottaDark: "#8c4a30",
  basalt: "#464449",
  arenaSand: "#cfb98f",
  sandDark: "#b89f74",
  water: "#4a7d7b",
  waterRim: "#cfc5b1",
  garden: "#5a7540",
  gardenDark: "#455e31",
  timber: "#6e4b34",
  wood: "#8f6342",
  bronze: "#6b5a3c",
  gold: "#d4a84f",
  shade: "#38302a",
  mosaicLight: "#ded4c0",
  mosaicDark: "#464247",
} as const;

export const POMPEII_LOOK: AncientLook = {
  wall: POMPEII_LM.plaster,
  brick: POMPEII_LM.brick,
  stone: POMPEII_LM.travertine,
  marble: POMPEII_LM.marble,
  trim: POMPEII_LM.marbleShade,
  roof: POMPEII_LM.terracotta,
  roofRib: POMPEII_LM.terracottaDark,
  timber: POMPEII_LM.timber,
  shutter: POMPEII_LM.wood,
  dark: POMPEII_LM.shade,
  gold: POMPEII_LM.gold,
  sand: POMPEII_LM.arenaSand,
  water: POMPEII_LM.water,
  foliage: POMPEII_LM.garden,
};

export const pompeiiCivicFinish: InteriorFinish = {
  floors: {
    living: "#cfc5b1",
    bedroom: "#c8bea8",
    attic: "#b5aa94",
    kitchen: "#a69780",
    wc: "#c4b89f",
    bath: "#d2c8b4",
    hall: "#d4cbb8",
  },
  planks: "#9e907a",
  hall: ["#dfd6c2", "#9e907a"],
  tiles: "#e6dfd0",
  beams: "#624632",
};

export const pompeiiBathsFinish: InteriorFinish = {
  floors: {
    living: "#d8d1c2",
    bedroom: "#cfc6b4",
    attic: "#b8ae9c",
    kitchen: "#a89c88",
    wc: "#c8c0b0",
    bath: "#4a7d7b",
    hall: "#dcd4c4",
  },
  planks: "#a69c8a",
  hall: ["#e2dac8", "#5b7e7a"],
  tiles: "#e8e2d4",
  beams: "#6d5540",
};

export const pompeiiWorkshopFinish: InteriorFinish = {
  floors: {
    living: "#9e7a5c",
    bedroom: "#aa8766",
    attic: "#8a6b50",
    kitchen: "#8c745c",
    wc: "#b5a68e",
    bath: "#9a8f7e",
    hall: "#8c7b68",
  },
  planks: "#6a4c36",
  hall: ["#9b8d78", "#6f6454"],
  tiles: "#cfc2a8",
  beams: "#563b28",
};

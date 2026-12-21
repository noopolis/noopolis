// Colour palettes and interior finishes for Classical Athens (c. 400 BC) bespoke landmarks:
// Pentelic cream-white marble, Hymettian grey-blue limestone, Attic bedrock strata, Classical Doric
// polychromy (cinnabar vermilion and Egyptian blue frieze accents), Laconian terracotta roof tiles,
// gilded bronze (Athena Parthenos & acroteria), patinated bronze (Athena Promachos), and cedar timber.
import type { InteriorFinish } from "../../../shared/layout/index.ts";

export interface AthensLandmarkPalette {
  marble: string;
  marbleWarm: string;
  marbleShade: string;
  poros: string;
  limestone: string;
  limestoneDark: string;
  rockLight: string;
  rockMid: string;
  rockDark: string;
  plaster: string;
  terracotta: string;
  terracottaLight: string;
  terracottaRib: string;
  marbleTile: string;
  marbleTileRib: string;
  tympanumBlue: string;
  eleusinian: string;
  redFrieze: string;
  blueTriglyph: string;
  ochre: string;
  gold: string;
  bronze: string;
  bronzeDark: string;
  bronzePatina: string;
  timber: string;
  water: string;
  sand: string;
  olive: string;
  oliveLight: string;
  oliveDark: string;
  lamp: string;
}

export const ATHENS_LOOK: AthensLandmarkPalette = {
  marble: "#f0e8d7",
  marbleWarm: "#e9dec6",
  marbleShade: "#d9cdb6",
  poros: "#c8b796",
  limestone: "#bfb093",
  limestoneDark: "#968871",
  rockLight: "#aba08c",
  rockMid: "#8c816f",
  rockDark: "#6e6557",
  plaster: "#e4d8be",
  terracotta: "#b46341",
  terracottaLight: "#c87852",
  terracottaRib: "#86442b",
  marbleTile: "#e9e0cc",
  marbleTileRib: "#cabda2",
  tympanumBlue: "#234269",
  eleusinian: "#525861",
  redFrieze: "#a13528",
  blueTriglyph: "#294b73",
  ochre: "#c9964a",
  gold: "#d9b350",
  bronze: "#8d6a36",
  bronzeDark: "#453726",
  bronzePatina: "#4f725f",
  timber: "#5a412c",
  water: "#487571",
  sand: "#ccb892",
  olive: "#6b7b50",
  oliveLight: "#819164",
  oliveDark: "#4f5e3b",
  lamp: "#f2ba5c",
};

export const TEMPLE_FINISH: InteriorFinish = {
  floors: { nave: "#efe7d6", chapel: "#dfd4be", storage: "#d2c6ae" },
  hall: ["#efe7d6", "#c2b499"],
  beams: "#5a412c",
};

export const CIVIC_FINISH: InteriorFinish = {
  floors: { meeting: "#d6c8ad", reception: "#c9ba9e", archive: "#c2b499", dining: "#b36544" },
  hall: ["#dfd4be", "#a89b84"],
  tiles: "#e4d8be",
  beams: "#5a412c",
};

export const STOA_FINISH: InteriorFinish = {
  floors: { passage: "#d8ccb4", meeting: "#c9ba9e", "shop-floor": "#c2b090" },
  hall: ["#e4d8be", "#b7ab96"],
  beams: "#5a412c",
};

export const OUTDOOR_STONE_FINISH: InteriorFinish = {
  floors: { meeting: "#b7ab96", reception: "#c9ba9e", leisure: "#ccb892" },
  hall: ["#c2b499", "#9b8e78"],
  beams: "#5a412c",
};

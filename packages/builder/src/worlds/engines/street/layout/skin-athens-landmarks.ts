// Colour palettes and interior finishes for Classical Athens (c. 400 BC) bespoke landmarks:
// Pentelic cream-white marble, Hymettian grey-blue limestone, Attic bedrock strata, Classical Doric
// polychromy (cinnabar vermilion and Egyptian blue frieze accents), Laconian terracotta roof tiles,
// gilded bronze (Athena Parthenos & acroteria), patinated bronze (Athena Promachos), and cedar timber.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export interface AthensLandmarkPalette {
  marble: string;
  marbleShade: string;
  limestone: string;
  limestoneDark: string;
  rockLight: string;
  rockMid: string;
  rockDark: string;
  plaster: string;
  terracotta: string;
  terracottaRib: string;
  marbleTile: string;
  marbleTileRib: string;
  tympanumBlue: string;
  eleusinian: string;
  redFrieze: string;
  blueTriglyph: string;
  gold: string;
  bronze: string;
  bronzePatina: string;
  timber: string;
  water: string;
  sand: string;
  olive: string;
  lamp: string;
}

export const ATHENS_LOOK: AthensLandmarkPalette = {
  marble: "#efe7d6",
  marbleShade: "#dfd4be",
  limestone: "#c2b499",
  limestoneDark: "#9b8e78",
  rockLight: "#aba08c",
  rockMid: "#8c816f",
  rockDark: "#6e6557",
  plaster: "#e4d8be",
  terracotta: "#b36544",
  terracottaRib: "#8a482e",
  marbleTile: "#e8e0cc",
  marbleTileRib: "#cdc1a7",
  tympanumBlue: "#274469",
  eleusinian: "#585d64",
  redFrieze: "#9c362a",
  blueTriglyph: "#2e4e72",
  gold: "#d4af52",
  bronze: "#8d6b38",
  bronzePatina: "#547462",
  timber: "#5a412c",
  water: "#4c7672",
  sand: "#ccb892",
  olive: "#6d7c52",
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

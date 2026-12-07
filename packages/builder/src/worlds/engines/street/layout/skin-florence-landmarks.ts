// Measured colour palettes for Florence's top 10 bespoke landmarks: exterior masonry, marble
// revetment, terracotta roofs, hardware, night lighting, and interior finishes sampled from
// verified Florence reference photography (docs/cities/florence/colours.md).
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export interface FlorenceLandmarkLook {
  stone: string;
  stoneDark: string;
  trim: string;
  marble: string;
  serpentine: string;
  pinkMarble: string;
  plaster: string;
  roof: string;
  shutter: string;
  gold: string;
  glass: string;
  lamp: string;
  dial: string;
  door: string;
  slabs: readonly string[];
  timber: string;
  vault: string;
  paint: readonly string[];
  finish: InteriorFinish;
}

const TIMBER = "#4e3728";

export const DUOMO_LOOK: FlorenceLandmarkLook = {
  stone: "#dbd6bb",
  stoneDark: "#b9b39b",
  trim: "#737069",
  marble: "#dbd6bb",
  serpentine: "#54644d",
  pinkMarble: "#645146",
  plaster: "#ebe3d2",
  roof: "#a06e3d",
  shutter: "#1e2221",
  gold: "#a99c6a",
  glass: "#35414a",
  lamp: "#d29a2f",
  dial: "#dbd6bb",
  door: "#645146",
  slabs: ["#dbd6bb", "#b9b39b", "#54644d", "#645146"],
  timber: TIMBER,
  vault: "#dbd6bb",
  paint: ["#a06e3d", "#54644d", "#645146", "#a99c6a"],
  finish: {
    floors: { nave: "#dbd6bb", crossing: "#b9b39b", chapel: "#9e5b3f", sacristy: "#9e5b3f" },
    hall: ["#dbd6bb", "#1e2221"],
    beams: TIMBER,
  },
};

export const CAMPANILE_LOOK: FlorenceLandmarkLook = {
  stone: "#dbd6bb",
  stoneDark: "#b9b39b",
  trim: "#737069",
  marble: "#dbd6bb",
  serpentine: "#1e2221",
  pinkMarble: "#645146",
  plaster: "#ebe3d2",
  roof: "#885a43",
  shutter: "#54644d",
  gold: "#a99c6a",
  glass: "#2b343b",
  lamp: "#d29a2f",
  dial: "#dbd6bb",
  door: "#615443",
  slabs: ["#b9b39b", "#737069"],
  timber: TIMBER,
  vault: "#b9b39b",
  paint: ["#dbd6bb", "#54644d", "#645146"],
  finish: {
    floors: { vestibule: "#b9b39b", chamber: "#737069", belfry: "#615443", terrace: "#885a43" },
    hall: ["#dbd6bb", "#54644d"],
    beams: TIMBER,
  },
};

export const BATTISTERO_LOOK: FlorenceLandmarkLook = {
  stone: "#dbd6bb",
  stoneDark: "#b9b39b",
  trim: "#1e2221",
  marble: "#dbd6bb",
  serpentine: "#1e2221",
  pinkMarble: "#b9b39b",
  plaster: "#ebe3d2",
  roof: "#dbd6bb",
  shutter: "#1e2221",
  gold: "#a99c6a",
  glass: "#2d3740",
  lamp: "#d29a2f",
  dial: "#dbd6bb",
  door: "#a99c6a",
  slabs: ["#dbd6bb", "#1e2221", "#b9b39b"],
  timber: TIMBER,
  vault: "#a99c6a",
  paint: ["#a99c6a", "#1e2221", "#dbd6bb"],
  finish: {
    floors: { hall: "#dbd6bb", scarsella: "#b9b39b", gallery: "#737069" },
    hall: ["#dbd6bb", "#1e2221"],
    beams: TIMBER,
  },
};

export const PALAZZO_VECCHIO_LOOK: FlorenceLandmarkLook = {
  stone: "#615443",
  stoneDark: "#4a4939",
  trim: "#737069",
  marble: "#dbd6bb",
  serpentine: "#243432",
  pinkMarble: "#89655a",
  plaster: "#ebe3d2",
  roof: "#885a43",
  shutter: "#353436",
  gold: "#a99c6a",
  glass: "#2c363e",
  lamp: "#d29a2f",
  dial: "#dbd6bb",
  door: "#615443",
  slabs: ["#9e5b3f", "#6f7272", "#dbd6bb"],
  timber: TIMBER,
  vault: TIMBER,
  paint: ["#a99c6a", "#885a43", "#243432", "#716951"],
  finish: {
    floors: { courtyard: "#6f7272", salone: "#9e5b3f", chamber: "#9e5b3f", belfry: "#615443" },
    hall: ["#dbd6bb", "#6f7272"],
    tiles: "#ebe3d2",
    beams: TIMBER,
  },
};

export const UFFIZI_LOOK: FlorenceLandmarkLook = {
  stone: "#737069",
  stoneDark: "#716951",
  trim: "#737069",
  marble: "#dbd6bb",
  serpentine: "#243432",
  pinkMarble: "#887064",
  plaster: "#928b76",
  roof: "#885a43",
  shutter: "#243432",
  gold: "#a99c6a",
  glass: "#6886a2",
  lamp: "#d29a2f",
  dial: "#e1ceae",
  door: "#4e3728",
  slabs: ["#6f7272", "#9e5b3f", "#dbd6bb"],
  timber: TIMBER,
  vault: "#ebe3d2",
  paint: ["#928b76", "#737069", "#a99c6a"],
  finish: {
    floors: { loggia: "#6f7272", corridor: "#9e5b3f", gallery: "#9e5b3f", vestibule: "#737069" },
    hall: ["#dbd6bb", "#737069"],
    tiles: "#ebe3d2",
    beams: TIMBER,
  },
};

export const PONTE_VECCHIO_LOOK: FlorenceLandmarkLook = {
  stone: "#bf8e5f",
  stoneDark: "#615443",
  trim: "#737069",
  marble: "#e1ceae",
  serpentine: "#243432",
  pinkMarble: "#887064",
  plaster: "#ba9040",
  roof: "#885a43",
  shutter: "#243432",
  gold: "#a99c6a",
  glass: "#39464f",
  lamp: "#d29a2f",
  dial: "#e1ceae",
  door: "#243432",
  slabs: ["#706d72", "#6f7272", "#9e5b3f"],
  timber: TIMBER,
  vault: "#e1ceae",
  paint: ["#ba9040", "#e1ceae", "#887064", "#243432"],
  finish: {
    floors: { roadway: "#706d72", bottega: "#9e5b3f", corridor: "#9e5b3f", terrace: "#6f7272" },
    hall: ["#e1ceae", "#737069"],
    tiles: "#e1ceae",
    beams: TIMBER,
  },
};

export const PALAZZO_PITTI_LOOK: FlorenceLandmarkLook = {
  stone: "#d69f65",
  stoneDark: "#bf8e5f",
  trim: "#737069",
  marble: "#dbd6bb",
  serpentine: "#54644d",
  pinkMarble: "#89655a",
  plaster: "#ebe3d2",
  roof: "#89655a",
  shutter: "#243432",
  gold: "#a99c6a",
  glass: "#313c45",
  lamp: "#d29a2f",
  dial: "#e1ceae",
  door: "#4e3728",
  slabs: ["#6f7272", "#9e5b3f", "#dbd6bb"],
  timber: TIMBER,
  vault: TIMBER,
  paint: ["#d69f65", "#a99c6a", "#54644d"],
  finish: {
    floors: { courtyard: "#6f7272", gallery: "#9e5b3f", apartment: "#9e5b3f", androne: "#737069" },
    hall: ["#dbd6bb", "#737069"],
    tiles: "#ebe3d2",
    beams: TIMBER,
  },
};

export const SANTA_CROCE_LOOK: FlorenceLandmarkLook = {
  stone: "#bac2c8",
  stoneDark: "#615443",
  trim: "#737069",
  marble: "#bac2c8",
  serpentine: "#1e2221",
  pinkMarble: "#645146",
  plaster: "#ebe3d2",
  roof: "#885a43",
  shutter: "#1e2221",
  gold: "#a99c6a",
  glass: "#34414b",
  lamp: "#d29a2f",
  dial: "#bac2c8",
  door: "#4e3728",
  slabs: ["#6f7272", "#9e5b3f", "#bac2c8"],
  timber: TIMBER,
  vault: TIMBER,
  paint: ["#bac2c8", "#1e2221", "#645146", "#885a43"],
  finish: {
    floors: { nave: "#9e5b3f", chapel: "#bac2c8", cloister: "#6f7272", sacristy: "#9e5b3f" },
    hall: ["#bac2c8", "#737069"],
    tiles: "#ebe3d2",
    beams: TIMBER,
  },
};

export const SMN_BASILICA_LOOK: FlorenceLandmarkLook = {
  stone: "#dbd6bb",
  stoneDark: "#89655a",
  trim: "#737069",
  marble: "#bac2c8",
  serpentine: "#1e2221",
  pinkMarble: "#645146",
  plaster: "#ebe3d2",
  roof: "#885a43",
  shutter: "#1e2221",
  gold: "#a99c6a",
  glass: "#333f48",
  lamp: "#d29a2f",
  dial: "#dbd6bb",
  door: "#4e3728",
  slabs: ["#4a4939", "#9e5b3f", "#dbd6bb"],
  timber: TIMBER,
  vault: "#ebe3d2",
  paint: ["#dbd6bb", "#1e2221", "#885a43"],
  finish: {
    floors: { nave: "#9e5b3f", chapel: "#dbd6bb", cloister: "#54644d", sacristy: "#9e5b3f" },
    hall: ["#dbd6bb", "#1e2221"],
    tiles: "#ebe3d2",
    beams: TIMBER,
  },
};

export const SMN_STATION_LOOK: FlorenceLandmarkLook = {
  stone: "#bf8e5f",
  stoneDark: "#d69f65",
  trim: "#353436",
  marble: "#e1ceae",
  serpentine: "#456856",
  pinkMarble: "#89655a",
  plaster: "#cbc4b6",
  roof: "#b7ad9d",
  shutter: "#456856",
  gold: "#a99c6a",
  glass: "#6886a2",
  lamp: "#f5cb78",
  dial: "#e1ceae",
  door: "#353436",
  slabs: ["#4a4939", "#e1ceae", "#97938d"],
  timber: "#615443",
  vault: "#97938d",
  paint: ["#bf8e5f", "#456856", "#cc363d", "#353436"],
  finish: {
    floors: { concourse: "#e1ceae", ticketing: "#97938d", platform: "#4a4939", arcade: "#706d72" },
    hall: ["#e1ceae", "#89655a"],
    tiles: "#e1ceae",
    beams: "#353436",
  },
};

export const PALAZZO_STROZZI_LOOK: FlorenceLandmarkLook = {
  stone: "#b8956a",
  stoneDark: "#96744c",
  trim: "#7a7872",
  marble: "#e1d6be",
  serpentine: "#3c4b3f",
  pinkMarble: "#8b6456",
  plaster: "#ece4d3",
  roof: "#945a3e",
  shutter: "#2c3130",
  gold: "#b89652",
  glass: "#2f3c46",
  lamp: "#f0c874",
  dial: "#e4d8bf",
  door: "#463222",
  slabs: ["#8a857c", "#a36347", "#dfd6c2"],
  timber: TIMBER,
  vault: "#dcd4c4",
  paint: ["#b8956a", "#7a7872", "#945a3e", "#4e3728"],
  finish: {
    floors: { office: "#c8a982", meeting: "#d4c3a4", reception: "#8f8a80", ops: "#b99a74", cafe: "#c79e72" },
    hall: ["#9b958b", "#77736c"],
    tiles: "#ece4d3",
    beams: TIMBER,
  },
};

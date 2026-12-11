// What the Berlin skin dresses its great landmarks in: colours and materials measured from reference photographs
// (docs/cities/berlin/colours.md). Shapes and interior programs live in berlin-landmark-*.ts.
import type { InteriorFinish } from "../../../shared/layout/index.ts";
import { OUDE_KERK_LOOK, type LandmarkLook } from "./skin-amsterdam-landmarks.ts";

export interface BerlinLandmarkPalette {
  sandstone: string;
  sandstoneWarm: string;
  sandstonePale: string;
  plinth: string;
  copper: string;
  copperDark: string;
  gold: string;
  brick: string;
  brickDark: string;
  zinc: string;
  slate: string;
  concrete: string;
  steel: string;
  steelDark: string;
  glass: string;
  glassDome: string;
  beaconRed: string;
  mastWhite: string;
  lampWarm: string;
  sphereGlow: string;
  domeGlow: string;
  dial: string;
  door: string;
  marble: string;
  crimson: string;
  oak: string;
  granite: string;
  graniteDark: string;
  limestone: string;
  limestoneLight: string;
  kunststein: string;
  ochreBrick: string;
  terracotta: string;
  glazeBlue: string;
  goldBright: string;
  bronze: string;
  cofferRed: string;
}

export const BERLIN_PALETTE: BerlinLandmarkPalette = {
  sandstone: "#cfc5b1",
  sandstoneWarm: "#c7b595",
  sandstonePale: "#d8ccb8",
  plinth: "#a49a89",
  copper: "#5a7768",
  copperDark: "#455d51",
  gold: "#d4a946",
  brick: "#a94932",
  brickDark: "#7d3826",
  zinc: "#797a7d",
  slate: "#585e64",
  concrete: "#b8b6af",
  steel: "#b9c2ca",
  steelDark: "#556268",
  glass: "#26333d",
  glassDome: "#8ea7c4",
  beaconRed: "#ff2929",
  mastWhite: "#ecebe6",
  lampWarm: "#f4cf88",
  sphereGlow: "#dce8f5",
  domeGlow: "#f7e8c4",
  dial: "#ebe2c8",
  door: "#362b23",
  marble: "#e6e0d4",
  crimson: "#8f2c2a",
  oak: "#6e4e34",
  granite: "#7d695e",
  graniteDark: "#5a4a41",
  limestone: "#c5bfb4",
  limestoneLight: "#dad4c8",
  kunststein: "#e5e0d5",
  ochreBrick: "#cca86c",
  terracotta: "#9b4c33",
  glazeBlue: "#265a7e",
  goldBright: "#e4b94a",
  bronze: "#4b5a52",
  cofferRed: "#8c4a46",
};

export const BRANDENBURGER_TOR_FINISH: InteriorFinish = {
  floors: { gallery: "#cfc5b1", storage: "#b8ae9b", hall: "#c6bca8" },
  hall: ["#d4cab6", "#968f83"],
};

export const REICHSTAG_FINISH: InteriorFinish = {
  floors: { council: "#d8d4ca", meeting: "#d2cdc2", office: "#d8d2c4", gallery: "#cfd6dc" },
  hall: ["#dad4c8", "#a49a89"],
};

// The Plenarsaal's Reichstag blue chairs on blue-grey carpet, the aluminium Bundesadler, Richter's Schwarz Rot Gold,
// the roof terrace's pale stone and the dome's steel ramps and mirror facets.
export interface ReichstagLook {
  readonly carpet: string;
  readonly chair: string;
  readonly government: string;
  readonly desk: string;
  readonly dais: string;
  readonly wall: string;
  readonly eagle: string;
  readonly flag: readonly [string, string, string];
  readonly terrace: string;
  readonly table: string;
  readonly ramp: string;
  readonly mirror: readonly [string, string];
}

export const REICHSTAG_LOOK: ReichstagLook = {
  carpet: "#8f97a8",
  chair: "#4d5ba6",
  government: "#3a3f4c",
  desk: "#d8d2c4",
  dais: "#b9b3a6",
  wall: "#e4e0d8",
  eagle: "#858c93",
  flag: ["#1d1d1f", "#b8312a", "#d9a72c"],
  terrace: "#c9c6bf",
  table: "#e9e6df",
  ramp: "#d5dade",
  mirror: ["#e8eef3", "#9fb0bf"],
};

export interface FernsehturmLook {
  readonly steelFacets: readonly [string, string, string, string];
  readonly steelBelt: string;
  readonly roofLight: string;
  readonly roofShade: string;
  readonly roofSoffit: string;
  readonly concreteSeam: string;
  readonly uplight: string;
  readonly windowGlass: string;
  // The Sphere's window panes: bronze-tinted glass by day, warm lit rooms behind them after dusk.
  readonly paneGlow: string;
  readonly mastRed: string;
  readonly mastWhite: string;
  readonly beaconRed: string;
  readonly woodRing: string;
  readonly railSteel: string;
  readonly barDark: string;
  readonly queueRope: string;
  readonly terrazzo: string;
  readonly terrazzoAccent: string;
  readonly deckFloor: string;
  readonly deckTrim: string;
  readonly cafeCore: string;
}

export const FERNSEHTURM_LOOK: FernsehturmLook = {
  steelFacets: ["#c8d3dd", "#b3c0cc", "#d4dde6", "#a4b2c0"],
  steelBelt: "#c2ccd6",
  roofLight: "#d6d3cb",
  roofShade: "#9b9992",
  roofSoffit: "#6d7176",
  concreteSeam: "#a8a69f",
  uplight: "#cfc9bb",
  windowGlass: "#243340",
  paneGlow: "#7d5430",
  mastRed: "#cc2622",
  mastWhite: "#ecebe6",
  beaconRed: "#ff2929",
  woodRing: "#9e734e",
  railSteel: "#49545c",
  barDark: "#353c42",
  queueRope: "#a6302d",
  terrazzo: "#cbc7be",
  terrazzoAccent: "#b2aea4",
  deckFloor: "#c4cacf",
  deckTrim: "#aab3ba",
  cafeCore: "#c9c4bc",
};

/** The Sphere café inside the Fernsehturm's ball: its lift core, panorama glazing and floors. `view` is what the
 * windows show of the city far below and the sky over it, from the bottom of a pane to its top. */
export const SPHERE_CAFE_LOOK = {
  coreWood: ["#4b3326", "#553a2b"], coreReveal: "#8d8a83", coreCut: "#2a2521", coreSlab: "#8f8a82", shaft: "#1b1a19", liftSteel: "#b9bdbf",
  liftSeam: "#3a3d40", liftFrame: "#6b7075", liftLamp: "#ffc27a", plinth: "#2f2c29",
  oak: "#8a603f", drehring: "#6e4a32", drehJoint: "#a7abad", terrazzo: "#b9b1a3",
  sill: "#5d6266", ledge: "#a77a52", mullion: "#30363b",
  view: ["#5b6a76", "#6f7f8b", "#8fa2b2", "#b7cbdc"], skyline: "#4f5c67",
  // The middle floor round the core: a rug, standing tables, plants and the pastry case by the counter.
  rug: "#7c3a2e", standTop: "#ddd6ca", standFoot: "#2b2725", pot: "#8f5b43",
  caseBody: "#4e3527", casePanel: "#3a2820", caseSteel: "#a3a9ad", caseGlass: "#d4e4ea", caseShelf: "#e9e2d6", caseLamp: "#ffe2b0",
  pastries: ["#c98a4b", "#e3b86e", "#8b4f2b", "#f0dcb4", "#b5562f"],
} as const;

export const FERNSEHTURM_FINISH: InteriorFinish = {
  floors: { gallery: "#c6cbd0", dining: "#c2b6a6", lobby: "#b8b6af" },
  hall: ["#c8cdd2", "#8e949a"],
};

export const BERLINER_DOM_FINISH: InteriorFinish = {
  floors: { chapel: "#d2c4aa", storage: "#b8ab94", hall: "#cbbba0" },
  hall: ["#e2d6c0", "#8d7c64"],
};

export const ROTES_RATHAUS_FINISH: InteriorFinish = {
  floors: { council: "#b6684b", meeting: "#caa67a", office: "#cbb898", archive: "#b4a58d" },
  hall: ["#dfd5c4", "#a94932"],
};

export const ALTES_MUSEUM_FINISH: InteriorFinish = {
  floors: { gallery: "#dfd5c3", storage: "#c5b9a6", hall: "#d8ccb8" },
  hall: ["#e6ded0", "#b0a490"],
};

export const KONZERTHAUS_FINISH: InteriorFinish = {
  floors: { theater: "#9b3b36", gallery: "#dfd5c2", lobby: "#d8ccb8" },
  hall: ["#ebe2d0", "#b89650"],
};

export const NEUES_MUSEUM_FINISH: InteriorFinish = {
  floors: { gallery: "#dcd3c2", reception: "#d6cec0", storage: "#b8aa96", hall: "#dfd8ca" },
  hall: ["#e3ddd0", "#b59674"],
};

export const ALTE_NATIONALGALERIE_FINISH: InteriorFinish = {
  floors: { gallery: "#dfd2bd", reception: "#d6c8b0", storage: "#baa990", hall: "#e4d9c6" },
  hall: ["#e8decb", "#b09672"],
};

export const PERGAMONMUSEUM_FINISH: InteriorFinish = {
  floors: { gallery: "#d8d3c9", reception: "#cfcac0", storage: "#b8b2a7", hall: "#ded9cf" },
  hall: ["#e4dfd5", "#9f998e"],
};

export const BODE_MUSEUM_FINISH: InteriorFinish = {
  floors: { gallery: "#e0d7c7", reception: "#e6dfd2", storage: "#c2b6a2", hall: "#ebe4d6" },
  hall: ["#ede7da", "#b3a38a"],
};

export const JAMES_SIMON_FINISH: InteriorFinish = {
  floors: { gallery: "#e6e1d7", reception: "#eae5dc", cafe: "#ded8cc", theater: "#cfc9bd", hall: "#ebe7de" },
  hall: ["#ece8df", "#c7c1b5"],
};

export const NEUE_SYNAGOGE_FINISH: InteriorFinish = {
  floors: { gallery: "#dfd2b8", reception: "#d9c8a6", chapel: "#e2d4b8", hall: "#e5d9c0" },
  hall: ["#e8dcc2", "#a87e4d"],
};

export const MOSSEHAUS_FINISH: InteriorFinish = {
  floors: { office: "#e8e1d0", meeting: "#ddd3bd", reception: "#d9cfb8", archive: "#cfc5ae", ops: "#c9bfa8" },
  hall: ["#efe8d8", "#8a5f0f"],
};

export const PRESSEHAUS_FINISH: InteriorFinish = {
  floors: { office: "#d4d8dc", meeting: "#ced6d2", cafe: "#ddd5c5", archive: "#c6ccd0", ops: "#bcc5ca" },
  hall: ["#dfe2e6", "#9fa7b0"],
};

export const LEIPZIGER_TOWER_FINISH: InteriorFinish = {
  floors: { office: "#e6e0d2", meeting: "#d9d2c0", reception: "#d4cdbd", breakroom: "#dcd3c0", storage: "#c9c1ae", archive: "#cdc4b0" },
  hall: ["#ece6da", "#8a5f0f"],
};

// St. Marienkirche: weathered red-brown brick over grey granite fieldstone, sandstone tracery, a dark tiled roof and
// the tower's verdigris copper; whitewashed inside, its pulpit and organ case dark oak, the Totentanz fresco in the
// tower hall.
export const MARIENKIRCHE_LOOK: LandmarkLook & { fieldstone: string; niche: string } = {
  ...OUDE_KERK_LOOK, brick: "#8a4634", stone: "#c9bfab", trim: "#a39985", slate: "#4a3f3b", copper: "#6c9a86", gold: "#d4ae52",
  fieldstone: "#8d8a83", niche: "#5d2c22", plaster: "#efebe2", vault: "#e6dfd0",
  finish: { floors: { chapel: "#b9b2a4", storage: "#a9a193" }, hall: ["#ece6da", "#8a4634"] },
};

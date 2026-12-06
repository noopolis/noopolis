// What the Berlin skin dresses its great landmarks in: colours and materials measured from reference photographs
// (docs/cities/berlin/colours.md). Shapes and interior programs live in berlin-landmark-*.ts.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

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
};

export const BRANDENBURGER_TOR_FINISH: InteriorFinish = {
  floors: { gallery: "#cfc5b1", storage: "#b8ae9b", hall: "#c6bca8" },
  hall: ["#d4cab6", "#968f83"],
};

export const REICHSTAG_FINISH: InteriorFinish = {
  floors: { council: "#d8d4ca", meeting: "#d2cdc2", office: "#d8d2c4", gallery: "#cfd6dc" },
  hall: ["#dad4c8", "#a49a89"],
};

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

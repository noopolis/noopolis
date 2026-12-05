// What the Amsterdam skin dresses its great landmarks in: colours and materials only. The shapes (towers, cupolas,
// windows, the rooms inside) are the landmark layouts' business (amsterdam-landmark-*.ts); a skin that drew the same
// map would hand them another look.
// - The Oude Kerk: dark red-brown brick with grey sandstone tracery, roofs and the upper tower in lead, oak inside.
// - The Paleis op de Dam: Bentheimer sandstone weathered to a warm grey, a slate roof, the cupola in green copper
//   under a gilded cog ship; white Italian marble in the Burgerzaal.
// - The Westerkerk: red brick banded in sandstone, slate roofs, the tower's stone stages and the blue and gold
//   imperial crown; whitewashed walls, oak benches and a white and gold organ case inside.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export interface LandmarkLook {
  brick: string;
  stone: string;
  trim: string;
  lead: string;
  slate: string;
  copper: string;
  gold: string;
  glass: string;
  // Lit window glass after dusk, and the clock faces.
  lamp: string;
  dial: string;
  door: string;
  // Inside: floor slabs, timber, white walls and marble, the organ's case and pipes, painted panels.
  slabs: readonly string[];
  oak: string;
  vault: string;
  plaster: string;
  marble: string;
  inlay: string;
  pipes: string;
  paint: readonly string[];
  bench: string;
  finish: InteriorFinish;
}

const oak = "#6b4a32";

export const OUDE_KERK_LOOK: LandmarkLook = {
  brick: "#6e3d30", stone: "#b9b0a0", trim: "#8f877a", lead: "#6d7478", slate: "#50585e", copper: "#5f8577", gold: "#d2ae52",
  glass: "#2b3540", lamp: "#f2cf86", dial: "#e9dfc2", door: "#3a2a22",
  slabs: ["#8d8a83", "#9b978e", "#827f78", "#a39f95"], oak, vault: "#7a5638", plaster: "#e8e2d4", marble: "#d9d3c4",
  inlay: "#5d5a55", pipes: "#c9ccce", paint: ["#8a3b2e", "#2f4f6b", "#c9a54e"], bench: "#5c3f2b",
  finish: { floors: { chapel: "#a7a297", storage: "#a49c8c" } },
};

export const PALEIS_LOOK: LandmarkLook = {
  brick: "#c4b496", stone: "#cdbf9f", trim: "#e2d6bb", lead: "#5a6166", slate: "#4b5257", copper: "#6f9c8a", gold: "#d9b44a",
  glass: "#2a333c", lamp: "#f4d690", dial: "#e9dfc2", door: "#3b3328",
  slabs: ["#e9e4d8", "#ddd6c6"], oak, vault: "#e9e2d0", plaster: "#efe9dc", marble: "#eee9df",
  inlay: "#6e6658", pipes: "#c9ccce", paint: ["#7c2f2a", "#2d4a66", "#c9a54e"], bench: "#6a4630",
  finish: { floors: { tribunal: "#e6e0d2", council: "#ece6d8" }, hall: ["#efe9dd", "#d9d0bd"] },
};

export const WESTERKERK_LOOK: LandmarkLook = {
  brick: "#7b3a2c", stone: "#cfc4ad", trim: "#b8ad96", lead: "#5d6468", slate: "#3f474d", copper: "#5f8577", gold: "#d8b048",
  glass: "#2b3540", lamp: "#f2cf86", dial: "#2f4f8f", door: "#3a2a22",
  slabs: ["#b5aea0", "#c2bcae"], oak, vault: "#8b6a4a", plaster: "#f1ede4", marble: "#e5e0d4",
  inlay: "#8e8778", pipes: "#d7dadc", paint: ["#9a3d2c", "#2c5a7a", "#c8a24a", "#5b7a3c"], bench: "#6a4a32",
  finish: { floors: { chapel: "#c8c1b2", storage: "#bdb5a5" } },
};

// The imperial crown of Maximilian on the Westertoren: blue enamel banded in gold.
export const CROWN_BLUE = "#2f5fa8";

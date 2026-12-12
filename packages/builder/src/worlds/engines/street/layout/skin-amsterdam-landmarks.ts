// What the Amsterdam skin dresses its great landmarks in: colours and materials only. The shapes (towers, cupolas,
// windows, the rooms inside) are the landmark layouts' business (amsterdam-landmark-*.ts); a skin that drew the same
// map would hand them another look.
// - The Oude Kerk: dark red-brown brick with grey sandstone tracery, roofs and the upper tower in lead, oak inside.
// - The Paleis op de Dam: Bentheimer sandstone weathered to a warm grey, a slate roof, the cupola in green copper
//   under a gilded cog ship; white Italian marble in the Burgerzaal.
// - The Westerkerk: red brick banded in sandstone, slate roofs, the tower's stone stages and the blue and gold
//   imperial crown; whitewashed walls, oak benches and a white and gold organ case inside.
// - The Nieuwe Kerk and the Zuiderkerk: brick and sandstone under slate, their turret and tower in lead grey.
import type { InteriorFinish } from "../../../shared/layout/index.ts";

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

// The Nieuwe Kerk on the Dam: late Gothic, brown-red brick with sandstone tracery and string courses, dark slate roofs
// and the lead-grey crossing turret; whitewashed walls and an oak pulpit inside.
export const NIEUWE_KERK_LOOK: LandmarkLook = {
  ...OUDE_KERK_LOOK, brick: "#74402f", stone: "#c4baa6", trim: "#9d9584", lead: "#5b6266", slate: "#434b51",
  vault: "#8a6a4a", plaster: "#f0ebe1", slabs: ["#9e998e", "#aaa598", "#938f86"],
};

// The Zuiderkerk (Hendrick de Keyser, 1611): red brick banded in sandstone, a slate roof with its row of dormers, the
// tower's stone octagon with its clocks under a lantern and spire clad dark grey again since the 2017 restoration.
export const ZUIDERKERK_LOOK: LandmarkLook = {
  ...WESTERKERK_LOOK, brick: "#82402f", stone: "#d2c7b0", trim: "#bcb19a", lead: "#4a4f53", slate: "#454c52", dial: "#e9dfc2",
};

// The Ronde Lutherse Kerk on the Singel: dark red-brown brick, sandstone plinth and cornices, white window frames and a
// white lantern, the dome in copper weathered green with darker seams, the ring roof round the drum in older copper.
export const RONDE_LUTHERSE_LOOK: LandmarkLook = {
  ...WESTERKERK_LOOK, brick: "#713a2c", stone: "#d6ccb8", trim: "#eee9de", lead: "#4f6f63", copper: "#5f9a84", gold: "#d6b04e",
  vault: "#efe9dc", plaster: "#f2eee5", bench: "#5a3d2b",
};

// The imperial crown of Maximilian on the Westertoren: blue enamel banded in gold.
export const CROWN_BLUE = "#2f5fa8";

// The Stopera (Wilhelm Holzbauer & Cees Dam, 1986): luminous white marble curved Amstel foyer,
// red-orange Amsterdam brick municipal wing, zinc stagehouse fly tower, warm oak council chamber.
export const STOPERA_LOOK: LandmarkLook = {
  brick: "#a45039",
  stone: "#eae4d8",
  trim: "#d8d1c2",
  lead: "#5a636b",
  slate: "#48515a",
  copper: "#5f8577",
  gold: "#d4ae52",
  glass: "#2b3b47",
  lamp: "#f3d58e",
  dial: "#ebe3cf",
  door: "#362b23",
  slabs: ["#ede8de", "#dcd5c6"],
  oak: "#7d5536",
  vault: "#ece7dc",
  plaster: "#f2ede3",
  marble: "#f0ebe1",
  inlay: "#726a5e",
  pipes: "#b8bec4",
  paint: ["#9c3932", "#315370", "#d4ae52"],
  bench: "#8e3a34",
  finish: {
    floors: { council: "#d8c7ab", lobby: "#ede8de", meeting: "#dfd5c3", reception: "#ebe5d8" },
    hall: ["#f0ebe1", "#d2cab8"],
  },
};

// NRC-gebouw at Rokin 65 / Nes (Cees Dam): natural beige Bentheimer stone plinth,
// translucent glass upper newsroom floors in charcoal aluminum framing, oak copy desks inside.
export const NRC_LOOK: LandmarkLook = {
  brick: "#985641",
  stone: "#d8ccb6",
  trim: "#e5dbc8",
  lead: "#3d454d",
  slate: "#373f47",
  copper: "#5f8577",
  gold: "#d4ae52",
  glass: "#395264",
  lamp: "#f4d892",
  dial: "#ebe3cf",
  door: "#2f2a25",
  slabs: ["#e3dccd", "#d4cbb8"],
  oak: "#7c5838",
  vault: "#e8e2d4",
  plaster: "#efeae0",
  marble: "#e6dfd1",
  inlay: "#545b61",
  pipes: "#3d454d",
  paint: ["#2e5f4d", "#8e3e34", "#d4ae52"],
  bench: "#3f5f4d",
  finish: {
    floors: { office: "#d9ccb6", meeting: "#d2d7cd", reception: "#e4ddd0", lobby: "#e7e0d2" },
    hall: ["#e6dfd1", "#c5b9a3"],
  },
};

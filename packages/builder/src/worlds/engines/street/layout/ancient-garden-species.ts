// Garden plants of Roman Campania with their drawn size and the basis for choosing them. Species come from the kinds
// published for Pompeian gardens (root cavities, carbonised remains, pollen, wall paintings: Jashemski 1979 and 1993);
// naming one for a given house without a record of that house is a reconstruction by analogy.
import type { Species, PlantClass } from "./ancient-garden-types.ts";

export interface SpeciesInfo {
  latin: string; cls: PlantClass;
  /** Crown radius and total height ranges, metres. */
  radius: [number, number]; height: [number, number];
  /** Bare trunk height as a fraction of total height (trees only). */
  trunk: number;
  crown: string; flower?: string; trunkColour?: string;
}

export const SPECIES: Readonly<Record<Species, SpeciesInfo>> = {
  laurel: { latin: "Laurus nobilis", cls: "tree", radius: [.9, 1.15], height: [2.4, 2.9], trunk: .5, crown: "#3d6a3a", trunkColour: "#5b4632" },
  cypress: { latin: "Cupressus sempervirens", cls: "tree", radius: [.38, .5], height: [2.7, 3.0], trunk: .12, crown: "#2f4f33", trunkColour: "#4d3d2c" },
  olive: { latin: "Olea europaea", cls: "tree", radius: [.9, 1.1], height: [2.2, 2.6], trunk: .45, crown: "#7e8b66", trunkColour: "#5e5546" },
  pomegranate: { latin: "Punica granatum", cls: "tree", radius: [.75, .95], height: [1.9, 2.3], trunk: .38, crown: "#5a8240", flower: "#c9482f", trunkColour: "#5b4632" },
  fig: { latin: "Ficus carica", cls: "tree", radius: [.95, 1.2], height: [2.1, 2.6], trunk: .35, crown: "#6c8f45", trunkColour: "#6b5d4b" },
  myrtle: { latin: "Myrtus communis", cls: "shrub", radius: [.4, .55], height: [.8, 1.15], trunk: 0, crown: "#4b7a45" },
  oleander: { latin: "Nerium oleander", cls: "shrub", radius: [.5, .7], height: [1.2, 1.6], trunk: 0, crown: "#587f4a", flower: "#d98aa0" },
  rose: { latin: "Rosa sp.", cls: "shrub", radius: [.32, .42], height: [.6, .85], trunk: 0, crown: "#527a40", flower: "#c05468" },
  box: { latin: "Buxus sempervirens", cls: "shrub", radius: [.3, .38], height: [.45, .6], trunk: 0, crown: "#335c34" },
  acanthus: { latin: "Acanthus mollis", cls: "ground", radius: [.38, .5], height: [.3, .45], trunk: 0, crown: "#6d9448" },
  ivy: { latin: "Hedera helix", cls: "ground", radius: [.4, .55], height: [.14, .22], trunk: 0, crown: "#3b5e35" },
  vine: { latin: "Vitis vinifera", cls: "vine", radius: [.5, .6], height: [1.9, 2.2], trunk: 0, crown: "#6b8f3e" },
  cabbage: { latin: "Brassica oleracea", cls: "crop", radius: [.2, .26], height: [.2, .3], trunk: 0, crown: "#7da05a" },
  onion: { latin: "Allium cepa", cls: "crop", radius: [.14, .18], height: [.16, .24], trunk: 0, crown: "#8bab5e" },
};

/** Planting palettes by use and wealth: what a bed's trees, shrubs and cover are drawn from, in order of preference. */
export const PALETTES: Readonly<Record<string, { trees: Species[]; shrubs: Species[]; cover: Species[] }>> = {
  "ornamental-rich": { trees: ["laurel", "cypress", "olive"], shrubs: ["myrtle", "oleander", "rose"], cover: ["acanthus", "ivy", "box"] },
  "ornamental-comfortable": { trees: ["laurel", "pomegranate"], shrubs: ["myrtle", "oleander", "rose"], cover: ["acanthus", "ivy"] },
  "ornamental-modest": { trees: ["fig", "pomegranate"], shrubs: ["rose", "myrtle"], cover: ["ivy", "acanthus"] },
  production: { trees: ["fig", "olive", "pomegranate"], shrubs: ["vine"], cover: ["cabbage", "onion"] },
  "production-kitchen": { trees: ["fig", "pomegranate"], shrubs: ["rose", "myrtle"], cover: ["cabbage", "onion"] },
  "production-orchard": { trees: ["fig", "olive", "pomegranate"], shrubs: ["myrtle", "vine"], cover: ["acanthus", "cabbage", "onion"] },
  "production-vineyard": { trees: ["fig", "olive"], shrubs: ["vine"], cover: ["vine", "cabbage"] },
};

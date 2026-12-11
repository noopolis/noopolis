// The kinds of street and park tree a real map draws, read from a city's open tree register by genus
// (scripts/city-map-bake-trees.ts), and how each grows: its usual height, the share of it that is bare trunk, how wide its
// crown spreads, its bark and its leaves through the year. Amsterdam's register (Bomen, Gemeente Amsterdam) inside the
// Singelgracht is about half elms, then plane trees, lindens and maples; Berlin's (Baumbestand Berlin) in Mitte about a
// quarter lindens and a quarter maples, then oaks, beeches, horse chestnuts and hornbeams. Pure data: the models are
// three/city-tree-models.ts, each tree's own size and lean three/city-tree-plan.ts.

/** The kinds, in file order (a baked map's `treeSpecies.names` lists them by these keys). */
export const TREE_KINDS = ["elm", "plane", "linden", "maple", "chestnut", "ash", "blossom", "birch", "willow", "poplar", "conifer", "oak", "beech", "robinia", "unknown",
  "jacaranda", "lapacho", "silk-floss", "tipa"] as const;
export type TreeKind = typeof TREE_KINDS[number];

// Genus (the register's first word) to kind. A genus not listed is a broad round crown, like a maple.
const GENUS: Readonly<Record<string, TreeKind>> = {
  Ulmus: "elm", Zelkova: "elm",
  Platanus: "plane",
  Jacaranda: "jacaranda", Handroanthus: "lapacho", Tabebuia: "lapacho", Ceiba: "silk-floss", Chorisia: "silk-floss", Tipuana: "tipa",
  Tilia: "linden", Carpinus: "linden", Ostrya: "linden",
  Acer: "maple", Liquidambar: "maple", Celtis: "maple", Parrotia: "maple", Castanea: "maple",
  Quercus: "oak", Fagus: "beech", Robinia: "robinia",
  Juglans: "maple", Catalpa: "maple", Paulownia: "maple", Morus: "maple", Koelreuteria: "maple", Tetradium: "maple", Corylus: "maple",
  Aesculus: "chestnut",
  Fraxinus: "ash", Gleditsia: "ash", Styphnolobium: "ash", Sophora: "ash", Pterocarya: "ash", Gymnocladus: "ash",
  Ailanthus: "ash", Phellodendron: "ash", Cladrastis: "ash",
  Prunus: "blossom", Malus: "blossom", Crataegus: "blossom", Amelanchier: "blossom", Pyrus: "blossom", Cornus: "blossom",
  Magnolia: "blossom", Cercis: "blossom", Sorbus: "blossom", Laburnum: "blossom", Cydonia: "blossom", Mespilus: "blossom",
  Hamamelis: "blossom", Syringa: "blossom", Cotoneaster: "blossom", Ficus: "blossom",
  Betula: "birch", Alnus: "birch", Ginkgo: "birch",
  Salix: "willow",
  Populus: "poplar",
  Taxus: "conifer", Pinus: "conifer", Ilex: "conifer", Picea: "conifer", Abies: "conifer", Thuja: "conifer", Chamaecyparis: "conifer",
  Cedrus: "conifer", Metasequoia: "conifer", Taxodium: "conifer", Sequoiadendron: "conifer", Sequoia: "conifer", Cupressus: "conifer",
  Larix: "conifer", Juniperus: "conifer", Pseudotsuga: "conifer", Tsuga: "conifer", Cupressocyparis: "conifer", Ginkgoaceae: "birch",
};

/** A register's scientific name ("Ulmus hollandica 'Vegeta'") as a kind; no name, or "Onbekend" / "Unbekannt", is unknown. */
export function treeKindOf(species: string): TreeKind {
  const genus = species.trim().split(/[\s']/)[0] ?? "";
  if (!/^[A-Z][a-z]+$/.test(genus) || genus === "Onbekend" || genus === "Unbekannt") return "unknown";
  // A genus not listed (under 1% of Amsterdam's register: katsura, tulip tree, tupelo) is a round broadleaf: a maple.
  return GENUS[genus] ?? "maple";
}

/** A register's height class ("d. 12 tot 15 m.") in metres, the middle of the class; 0 when it gives none. */
export function registerHeightM(heightClass: string): number {
  const letter = /^([a-g])\./.exec(heightClass.trim())?.[1];
  return letter ? ({ a: 4.5, b: 7.5, c: 10.5, d: 13.5, e: 16.5, f: 21, g: 26 } as const)[letter as "a"] : 0;
}

// Leaves through the year as day-of-year marks: bare until `out` starts, full from `full`, turning from `turn`, bare
// again at `fall`; spring, summer and autumn colours, and a blossom colour for the weeks after `out` for those that flower.
export interface LeafYear {
  out: number; full: number; turn: number; fall: number;
  spring: string; summer: readonly string[]; autumn: readonly string[]; blossom?: string;
  // A conifer keeps its needles: the year only darkens them a little in winter.
  evergreen?: boolean;
}

// How a kind grows: its usual height in metres where the register gives none; the share of the height that is bare
// trunk; the crown's width over the height; its outline (`form`); bark colours; the year of its leaves.
export interface TreeForm {
  heightM: number;
  trunk: number;
  width: number;
  form: "vase" | "dome" | "egg" | "round" | "airy" | "small" | "narrow" | "weeping" | "column" | "cone" | "broad";
  bark: readonly [string, string];
  leaves: LeafYear;
}

export const TREE_FORMS: Readonly<Record<TreeKind, TreeForm>> = {
  jacaranda: { heightM: 13, trunk: .36, width: .96, form: "vase", bark: ["#655044", "#504137"],
    leaves: { out: 117, full: 165, turn: 302, fall: 352, spring: "#9383bb", summer: ["#658441", "#547535"],
      autumn: ["#b4a04a"], blossom: "#9b79dd" } },
  lapacho: { heightM: 12, trunk: .33, width: .82, form: "airy", bark: ["#49382e", "#624e45"],
    leaves: { out: 64, full: 111, turn: 288, fall: 332, spring: "#d280a0", summer: ["#4c7339", "#637d39"],
      autumn: ["#cca643"], blossom: "#eb80ac" } },
  "silk-floss": { heightM: 15, trunk: .36, width: .8, form: "broad", bark: ["#61704b", "#67764d"],
    leaves: { out: 110, full: 142, turn: 288, fall: 338, spring: "#7c9347", summer: ["#587b41", "#486e36"],
      autumn: ["#bba545"], blossom: "#e7779c" } },
  tipa: { heightM: 18, trunk: .32, width: 1.05, form: "broad", bark: ["#645747", "#433b33"],
    leaves: { out: 153, full: 184, turn: 318, fall: 365, spring: "#8a9b50", summer: ["#546733", "#60733b"],
      autumn: ["#b9a443"], blossom: "#efbe46" } },
  // Dutch elms: a tall clean trunk forking into a broad vase, its top rounded; dark green, butter yellow in November.
  elm: { heightM: 15, trunk: .36, width: .78, form: "vase", bark: ["#4a4038", "#3d342d"],
    leaves: { out: 95, full: 125, turn: 290, fall: 325, spring: "#838e4f", summer: ["#4c6430", "#435d2b", "#566d36", "#3e5729"],
      autumn: ["#b89a3a", "#a78a33", "#c2a54a"] } },
  // London planes: the biggest crowns of the canals, open and uneven, on a mottled grey, olive and cream trunk.
  plane: { heightM: 20, trunk: .3, width: .85, form: "dome", bark: ["#8d8a72", "#b9b293"],
    leaves: { out: 115, full: 145, turn: 285, fall: 335, spring: "#7b8b4f", summer: ["#557038", "#4d6a33", "#5f793f"],
      autumn: ["#a8853f", "#9b7a3c", "#b59350"] } },
  // Lindens: a dense pointed egg of a crown, light green, yellow early in autumn.
  linden: { heightM: 15, trunk: .26, width: .62, form: "egg", bark: ["#4e463d", "#433b33"],
    leaves: { out: 105, full: 130, turn: 270, fall: 310, spring: "#8c9a58", summer: ["#5d7a35", "#55732f", "#668240"],
      autumn: ["#c9ad3f", "#bfa03a", "#d4b84d"] } },
  // Maples, oaks and the other broad round crowns: dense, mid green, orange to red in October.
  maple: { heightM: 12, trunk: .28, width: .8, form: "round", bark: ["#544a40", "#463d34"],
    leaves: { out: 100, full: 128, turn: 275, fall: 315, spring: "#879452", summer: ["#4f6b31", "#5a7538", "#46622c"],
      autumn: ["#c4762f", "#b3512a", "#d0913a", "#a8452a"] } },
  // Horse chestnuts: a heavy dark dome, white candles in May, brown and rusty from early autumn.
  chestnut: { heightM: 16, trunk: .25, width: .85, form: "dome", bark: ["#4b4036", "#3f362e"],
    leaves: { out: 88, full: 115, turn: 255, fall: 300, spring: "#788b4c", summer: ["#3f5c28", "#456330", "#3a5626"],
      autumn: ["#9a6a35", "#8c5b30", "#a87b3c"], blossom: "#ece6d6" } },
  // Ashes, robinias, honey locusts and wingnuts: a light, open crown of small leaflets, late to leaf.
  ash: { heightM: 14, trunk: .34, width: .7, form: "airy", bark: ["#5e584d", "#4f4a41"],
    leaves: { out: 120, full: 148, turn: 280, fall: 310, spring: "#949e60", summer: ["#6b8a3d", "#637f38", "#768f45"],
      autumn: ["#cdb349", "#bfa543", "#d6bf5e"] } },
  // Cherries, apples, hawthorns and pears: small round crowns, pink and white in April.
  blossom: { heightM: 6, trunk: .3, width: .9, form: "small", bark: ["#4a3a35", "#5a4640"],
    leaves: { out: 92, full: 128, turn: 275, fall: 315, spring: "#859457", summer: ["#4e6b30", "#58733a", "#4a6230"],
      autumn: ["#c06a34", "#b5542f", "#cf8c3e"], blossom: "#efc8d2" } },
  // Birches, alders and ginkgos: narrow and light; birches pale-barked, gold in autumn.
  birch: { heightM: 13, trunk: .3, width: .45, form: "narrow", bark: ["#dcd8cc", "#b9b4a8"],
    leaves: { out: 98, full: 125, turn: 280, fall: 318, spring: "#96a162", summer: ["#6d8a3e", "#66843a", "#75914a"],
      autumn: ["#d9bd45", "#cfb03f", "#e2c85a"] } },
  // Weeping willows by the water: a curtain of long thin leaves falling to the bank, the first green of spring.
  willow: { heightM: 13, trunk: .22, width: 1, form: "weeping", bark: ["#5d5446", "#4d453a"],
    leaves: { out: 75, full: 110, turn: 300, fall: 335, spring: "#99a165", summer: ["#7a9447", "#738c42", "#829c50"],
      autumn: ["#c9ba55", "#bfae4c", "#d1c166"] } },
  // Poplars: tall narrow columns, shimmering grey green.
  poplar: { heightM: 22, trunk: .18, width: .32, form: "column", bark: ["#6a6458", "#57524a"],
    leaves: { out: 100, full: 130, turn: 285, fall: 315, spring: "#909b5e", summer: ["#5b7a3e", "#62803f", "#567338"],
      autumn: ["#d2bb4a", "#c8ae44", "#dbc65e"] } },
  // Yews, pines, hollies and other conifers: dark all year.
  conifer: { heightM: 9, trunk: .15, width: .5, form: "cone", bark: ["#4a3a2e", "#3e3127"],
    leaves: { out: 0, full: 0, turn: 400, fall: 400, spring: "#2a3b28", summer: ["#2f4a2c", "#2a4229", "#355231"],
      autumn: ["#2f4a2c"], evergreen: true } },
  // English and sessile oaks: a broad, uneven crown of heavy lumps on a thick furrowed trunk, dark green, holding
  // their leaves late into autumn as dull rust and brown.
  oak: { heightM: 16, trunk: .3, width: .95, form: "broad", bark: ["#4f473e", "#3c352e"],
    leaves: { out: 112, full: 140, turn: 290, fall: 340, spring: "#8a9650", summer: ["#435f2b", "#4b662f", "#3d5827", "#52692f"],
      autumn: ["#9c6f34", "#8a5f2d", "#a87e3e"] } },
  // Beeches (the Tiergarten's, and the old beeches of the squares): a dense high dome on a smooth silver-grey trunk,
  // fresh light green in May and copper in autumn.
  beech: { heightM: 20, trunk: .28, width: .82, form: "dome", bark: ["#8b8a83", "#a3a29a"],
    leaves: { out: 110, full: 135, turn: 285, fall: 325, spring: "#9fb05c", summer: ["#4d6a2f", "#55722f", "#466528"],
      autumn: ["#b3672c", "#a45a28", "#c07a34"] } },
  // Robinias: an open, ragged crown of small leaflets on a deeply ridged trunk, a light yellow green, white racemes in June.
  robinia: { heightM: 15, trunk: .36, width: .66, form: "airy", bark: ["#5d5147", "#4a4139"],
    leaves: { out: 125, full: 150, turn: 282, fall: 312, spring: "#a2ac66", summer: ["#78923f", "#6f8a3b", "#83994a"],
      autumn: ["#cfbd52", "#c4b04a", "#d9c763"], blossom: "#eeeadb" } },
  // A tree the register does not know (a private garden's): drawn as one of the common forms by its own seed.
  unknown: { heightM: 10, trunk: .3, width: .75, form: "round", bark: ["#544a40", "#463d34"],
    leaves: { out: 100, full: 128, turn: 278, fall: 318, spring: "#879452", summer: ["#506b32", "#5a7538", "#48632d"],
      autumn: ["#bf8a36", "#b3702f", "#c99a42"] } },
};

/** The kinds an unknown tree is drawn as, picked by its seed: the common garden trees of Amsterdam's courtyards. */
export const GARDEN_KINDS: readonly Exclude<TreeKind, "unknown">[] = ["maple", "linden", "birch", "blossom", "ash", "elm"];

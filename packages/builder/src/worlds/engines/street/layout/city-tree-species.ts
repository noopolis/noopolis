// The kinds of street and park tree a real map draws, read from a city's open tree register by genus
// (scripts/city-map-bake-trees.ts), and how each grows: its usual height, the share of it that is bare trunk, how wide its
// crown spreads, its bark and its leaves through the year. Amsterdam's register (Bomen, Gemeente Amsterdam) inside the
// Singelgracht is about half elms, then plane trees, lindens and maples; Berlin's (Baumbestand Berlin) in Mitte about a
// quarter lindens and a quarter maples, then oaks, beeches, horse chestnuts and hornbeams. Pure data: the models are
// three/city-tree-models.ts, each tree's own size and lean three/city-tree-plan.ts.

/** The kinds, in file order (a baked map's `treeSpecies.names` lists them by these keys). */
export const TREE_KINDS = ["elm", "plane", "linden", "maple", "chestnut", "ash", "blossom", "birch", "willow", "poplar", "conifer", "oak", "beech", "robinia", "unknown",
  "jacaranda", "lapacho", "silk-floss", "tipa", "ficus", "olive", "umbrella", "pine", "cypress", "cherry", "palm", "ginkgo"] as const;
export type TreeKind = typeof TREE_KINDS[number];

// Genus (the register's first word) to kind. A genus not listed is a broad round crown, like a maple.
const GENUS: Readonly<Record<string, TreeKind>> = {
  Jacaranda: "jacaranda", Tabebuia: "lapacho", Handroanthus: "lapacho", Ceiba: "silk-floss", Chorisia: "silk-floss", Tipuana: "tipa",
  Olea: "olive", Washingtonia: "palm", Phoenix: "palm", Syagrus: "palm", Butia: "palm", Melia: "ash", Ligustrum: "ficus",
  Ulmus: "elm", Zelkova: "elm",
  Platanus: "plane",
  Tilia: "linden", Carpinus: "linden", Ostrya: "linden",
  Acer: "maple", Liquidambar: "maple", Celtis: "maple", Parrotia: "maple", Castanea: "maple",
  Quercus: "oak", Fagus: "beech", Robinia: "robinia",
  Juglans: "maple", Catalpa: "maple", Paulownia: "maple", Morus: "maple", Koelreuteria: "maple", Tetradium: "maple", Corylus: "maple",
  Aesculus: "chestnut",
  Fraxinus: "ash", Gleditsia: "ash", Styphnolobium: "ash", Sophora: "ash", Pterocarya: "ash", Gymnocladus: "ash",
  Ailanthus: "ash", Phellodendron: "ash", Cladrastis: "ash",
  Prunus: "cherry", Malus: "blossom", Crataegus: "blossom", Amelanchier: "blossom", Pyrus: "blossom", Cornus: "blossom",
  Magnolia: "blossom", Cercis: "blossom", Sorbus: "blossom", Laburnum: "blossom", Cydonia: "blossom", Mespilus: "blossom",
  Hamamelis: "blossom", Syringa: "blossom", Cotoneaster: "blossom", Ficus: "ficus",
  Betula: "birch", Alnus: "birch", Ginkgo: "ginkgo",
  Salix: "willow",
  Populus: "poplar",
  Taxus: "conifer", Pinus: "pine", Ilex: "conifer", Picea: "conifer", Abies: "conifer", Thuja: "conifer", Chamaecyparis: "conifer",
  Cedrus: "conifer", Metasequoia: "conifer", Taxodium: "conifer", Sequoiadendron: "conifer", Sequoia: "conifer", Cupressus: "cypress",
  Larix: "conifer", Juniperus: "conifer", Pseudotsuga: "conifer", Tsuga: "conifer", Cupressocyparis: "conifer", Ginkgoaceae: "birch",
};

/** A register's scientific name ("Ulmus hollandica 'Vegeta'") as a kind; no name, or "Onbekend" / "Unbekannt", is unknown. */
export function treeKindOf(species: string): TreeKind {
  if (/^Pinus pinea\b/.test(species.trim())) return "umbrella";
  if (/^No identificado/i.test(species)) return "unknown";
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
  spring: string; summer: readonly string[]; autumn: readonly string[]; blossom?: string; bloom?: readonly [number, number];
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

const evergreen = (...summer: string[]): LeafYear => ({
  out: 0, full: 0, turn: 400, fall: 400, spring: summer[0]!, summer, autumn: summer, evergreen: true,
});

export const TREE_FORMS: Readonly<Record<TreeKind, TreeForm>> = {
  // Dutch elms: a tall clean trunk forking into a broad vase, its top rounded; dark olive-grey green, butter yellow in November.
  elm: { heightM: 15, trunk: .36, width: .78, form: "vase", bark: ["#4a4038", "#3d342d"],
    leaves: { out: 95, full: 125, turn: 290, fall: 325, spring: "#6e7a5d", summer: ["#5b6753", "#53604c", "#636f58", "#4d5947"],
      autumn: ["#ab8d34", "#9c802e", "#b59842"] } },
  // London planes: the biggest crowns of the canals, open and uneven, on a mottled grey, olive and cream trunk.
  plane: { heightM: 20, trunk: .3, width: .85, form: "dome", bark: ["#8d8a72", "#b9b293"],
    leaves: { out: 115, full: 145, turn: 285, fall: 335, spring: "#6a765a", summer: ["#636f59", "#5c6853", "#6a765e"],
      autumn: ["#9c7b38", "#8f7035", "#a98948"] } },
  // Lindens: a dense pointed egg of a crown, muted olive-grey green, yellow early in autumn.
  linden: { heightM: 15, trunk: .26, width: .62, form: "egg", bark: ["#4e463d", "#433b33"],
    leaves: { out: 105, full: 130, turn: 270, fall: 310, spring: "#727e5e", summer: ["#647059", "#5c6852", "#6b775e"],
      autumn: ["#baa038", "#b09333", "#c4ab45"] } },
  // Maples, oaks and the other broad round crowns: dense, muted olive green, orange to red in October.
  maple: { heightM: 12, trunk: .28, width: .8, form: "round", bark: ["#544a40", "#463d34"],
    leaves: { out: 100, full: 128, turn: 275, fall: 315, spring: "#6f7b5c", summer: ["#5e6a54", "#66725a", "#56624e"],
      autumn: ["#b56c2b", "#a44a26", "#c08535", "#993f26"] } },
  // Horse chestnuts: a heavy dark dome, white candles in May, brown and rusty from early autumn.
  chestnut: { heightM: 16, trunk: .25, width: .85, form: "dome", bark: ["#4b4036", "#3f362e"],
    leaves: { out: 88, full: 115, turn: 255, fall: 300, spring: "#657256", summer: ["#4f5c49", "#56634f", "#485543"],
      autumn: ["#8f6130", "#82542b", "#9c7137"], blossom: "#e8e2d2", bloom: [125, 149] } },
  // Ashes, robinias, honey locusts and wingnuts: a light, open crown of small leaflets, late to leaf.
  ash: { heightM: 14, trunk: .34, width: .7, form: "airy", bark: ["#5e584d", "#4f4a41"],
    leaves: { out: 120, full: 148, turn: 280, fall: 310, spring: "#758062", summer: ["#67735c", "#606c56", "#6e7a62"],
      autumn: ["#bca442", "#b0983d", "#c7b054"] } },
  // Cherries, apples, hawthorns and pears: small round crowns, pink and white in April.
  blossom: { heightM: 6, trunk: .3, width: .9, form: "small", bark: ["#4a3a35", "#5a4640"],
    leaves: { out: 92, full: 128, turn: 275, fall: 315, spring: "#6f7b5d", summer: ["#5e6a55", "#67735c", "#57634f"],
      autumn: ["#b0612f", "#a64d2b", "#bf8038"], blossom: "#e8c2cc" } },
  // Birches, alders and ginkgos: narrow and light; birches pale-barked, gold in autumn.
  birch: { heightM: 13, trunk: .3, width: .45, form: "narrow", bark: ["#dcd8cc", "#b9b4a8"],
    leaves: { out: 98, full: 125, turn: 280, fall: 318, spring: "#778264", summer: ["#69755e", "#626e58", "#707c64"],
      autumn: ["#c7ad3e", "#bda138", "#d0b850"] } },
  // Weeping willows by the water: a curtain of long thin leaves falling to the bank, the first green of spring.
  willow: { heightM: 13, trunk: .22, width: 1, form: "weeping", bark: ["#5d5446", "#4d453a"],
    leaves: { out: 75, full: 110, turn: 300, fall: 335, spring: "#788365", summer: ["#6d7861", "#65715b", "#747f67"],
      autumn: ["#b8aa4c", "#afa045", "#c2b35c"] } },
  // Poplars: tall narrow columns, shimmering grey green.
  poplar: { heightM: 22, trunk: .18, width: .32, form: "column", bark: ["#6a6458", "#57524a"],
    leaves: { out: 100, full: 130, turn: 285, fall: 315, spring: "#737e62", summer: ["#626e5b", "#697561", "#5b6755"],
      autumn: ["#c2ac43", "#b8a03d", "#cbb655"] } },
  // Yews, pines, hollies and other conifers: dark all year.
  conifer: { heightM: 9, trunk: .15, width: .5, form: "cone", bark: ["#4a3a2e", "#3e3127"],
    leaves: { out: 0, full: 0, turn: 400, fall: 400, spring: "#3b483d", summer: ["#404e42", "#3a473c", "#475548"],
      autumn: ["#404e42"], evergreen: true } },
  // English and sessile oaks: a broad, uneven crown of heavy lumps on a thick furrowed trunk, dark green, holding
  // their leaves late into autumn as dull rust and brown.
  oak: { heightM: 16, trunk: .3, width: .95, form: "broad", bark: ["#4f473e", "#3c352e"],
    leaves: { out: 112, full: 140, turn: 290, fall: 340, spring: "#798362", summer: ["#5d6953", "#647059", "#55614d", "#69745c"],
      autumn: ["#9c6f34", "#8a5f2d", "#a87e3e"] } },
  // Beeches (the Tiergarten's, and the old beeches of the squares): a dense high dome on a smooth silver-grey trunk,
  // fresh light green in May and copper in autumn.
  beech: { heightM: 20, trunk: .28, width: .82, form: "dome", bark: ["#8b8a83", "#a3a29a"],
    leaves: { out: 110, full: 135, turn: 285, fall: 325, spring: "#808a68", summer: ["#616e57", "#68755c", "#5a6752"],
      autumn: ["#b3672c", "#a45a28", "#c07a34"] } },
  // Robinias: an open, ragged crown of small leaflets on a deeply ridged trunk, soft sage green, white racemes in June.
  robinia: { heightM: 15, trunk: .36, width: .66, form: "airy", bark: ["#5d5147", "#4a4139"],
    leaves: { out: 125, full: 150, turn: 282, fall: 312, spring: "#828b6b", summer: ["#6d7960", "#66725a", "#748066"],
      autumn: ["#cfbd52", "#c4b04a", "#d9c763"], blossom: "#eeeadb", bloom: [140, 162] } },
  jacaranda: { heightM: 13, trunk: .31, width: 1.04, form: "vase", bark: ["#54473c", "#756653"],
    leaves: { out: 115, full: 155, turn: 310, fall: 350, spring: "#86a05b", summer: ["#557b45", "#71944f"],
      autumn: ["#bbaa53"], blossom: "#9870d9", bloom: [115, 150] } },
  lapacho: { heightM: 11, trunk: .34, width: .89, form: "broad", bark: ["#514238", "#675546"],
    leaves: { out: 62, full: 103, turn: 290, fall: 333, spring: "#93a966", summer: ["#4c733a", "#63854b"],
      autumn: ["#c59f46"], blossom: "#ed88b6", bloom: [62, 92] } },
  "silk-floss": { heightM: 14, trunk: .39, width: .94, form: "round", bark: ["#6e784d", "#554e39"],
    leaves: { out: 92, full: 116, turn: 265, fall: 312, spring: "#92a45e", summer: ["#608540", "#577542"],
      autumn: ["#ac8637"], blossom: "#e088ab", bloom: [228, 287] } },
  tipa: { heightM: 18, trunk: .29, width: 1.15, form: "broad", bark: ["#594738", "#473629"],
    leaves: { out: 98, full: 129, turn: 321, fall: 358, spring: "#9aaa5c", summer: ["#567b37", "#698749"],
      autumn: ["#c2983e"], blossom: "#f4bd45", bloom: [147, 177] } },
  ficus: { heightM: 10, trunk: .22, width: .98, form: "dome", bark: ["#928571", "#aca694"], leaves: evergreen("#385f36", "#497542") },
  olive: { heightM: 7, trunk: .24, width: 1.1, form: "airy", bark: ["#6c5942", "#908269"], leaves: evergreen("#78835a", "#83916d") },
  umbrella: { heightM: 17, trunk: .57, width: .97, form: "dome", bark: ["#754936", "#513b30"], leaves: evergreen("#355635", "#496938") },
  pine: { heightM: 17, trunk: .3, width: .55, form: "cone", bark: ["#805540", "#674332"], leaves: evergreen("#34533a", "#3c623c") },
  cypress: { heightM: 16, trunk: .09, width: .22, form: "column", bark: ["#584b3a", "#68543d"], leaves: evergreen("#25462f", "#315438") },
  cherry: { heightM: 7, trunk: .26, width: 1.09, form: "small", bark: ["#593d39", "#917060"],
    leaves: { out: 82, full: 119, turn: 271, fall: 310, spring: "#92a159", summer: ["#59793c", "#4d6832"],
      autumn: ["#be582d"], blossom: "#ffd1df", bloom: [82, 105] } },
  palm: { heightM: 12, trunk: .72, width: .65, form: "vase", bark: ["#87664d", "#ae9471"], leaves: evergreen("#4d7839", "#5a803b") },
  ginkgo: { heightM: 15, trunk: .3, width: .55, form: "egg", bark: ["#655d4d", "#73685b"],
    leaves: { out: 98, full: 125, turn: 292, fall: 328, spring: "#97a759", summer: ["#76933b", "#668638"], autumn: ["#edc338"] } },
  // A tree the register does not know (a private garden's): drawn as one of the common forms by its own seed.
  unknown: { heightM: 10, trunk: .3, width: .75, form: "round", bark: ["#544a40", "#463d34"],
    leaves: { out: 100, full: 128, turn: 278, fall: 318, spring: "#737e60", summer: ["#606c56", "#67735c", "#586450"],
      autumn: ["#bf8a36", "#b3702f", "#c99a42"] } },
};

/** The kinds an unknown tree is drawn as, picked by its seed: the common garden trees of Amsterdam's courtyards. */
export const GARDEN_KINDS: readonly Exclude<TreeKind, "unknown">[] = ["maple", "linden", "birch", "blossom", "ash", "elm"];

// Where a map records only positions, use a repeatable local mix. Register entries always take precedence.
const mediterranean = ["cypress", "olive", "umbrella", "olive", "plane", "pine"] as const;
const buenosAires = ["ash", "plane", "tipa", "jacaranda", "ficus", "ash", "linden", "silk-floss", "lapacho"] as const;
const regional: Readonly<Record<string, readonly Exclude<TreeKind, "unknown">[]>> = {
  "amsterdam-ndsm": ["elm", "poplar", "elm", "willow", "plane", "birch"],
  "berlin-zehlendorf": ["linden", "maple", "oak", "pine", "beech", "birch"],
  "buenos-aires": buenosAires, "buenos-aires-almagro": buenosAires,
  athens: mediterranean, pompeii: mediterranean, rome: ["umbrella", "umbrella", ...mediterranean],
  florence: ["plane", "cypress", "linden", ...mediterranean], doral: ["palm", "ficus", "palm", "oak", "pine"],
  evian: ["plane", "chestnut", "maple", "conifer", "beech"], "new-york": ["plane", "elm", "oak", "maple", "ginkgo"],
  paris: ["plane", "chestnut", "linden", "plane", "maple"], tokyo: ["cherry", "ginkgo", "elm", "cherry", "pine"],
};

export const gardenKinds = (city: string): readonly Exclude<TreeKind, "unknown">[] => regional[city] ?? GARDEN_KINDS;

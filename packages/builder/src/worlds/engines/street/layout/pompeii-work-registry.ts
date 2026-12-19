// Data-driven P-LOD registry for Pompeii AD 79 fullonicae, recorded-trade workshops, Suburban/Sarno/Republican
// baths, and attested private domus balnea. Keyed strictly by P-LOD parcel id (never hard-coded map indices).
import type { Point2 } from "../../../shared/layout/index.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { POMPEII_BAKERIES, POMPEII_BARS, type PompeiiHouse } from "./pompeii-house-plan.ts";
import { GENERIC_WORK_SOURCE, WORK_SOURCES } from "./pompeii-work-sources.ts";

export interface CutawayLabelSpec {
  readonly name: string;
  readonly local: Point2;
}

export type PompeiiTradeKind =
  | "fullonica"
  | "tannery"
  | "dyer"
  | "smith"
  | "gem-cutter"
  | "lamp-maker"
  | "oil-press"
  | "sculptor"
  | "painter"
  | "soap"
  | "scribe"
  | "carpenter"
  | "craft"
  | "suburban-baths"
  | "sarno-baths"
  | "republican-baths"
  | "private-bath";

export interface PompeiiWorkSpec {
  readonly kind: PompeiiTradeKind;
  readonly title: string;
  readonly visit: string;
  /** Optional explicit P-LOD room ids where trade or bath fittings are placed (keeping domestic rooms intact). */
  readonly workRooms?: readonly string[];
  /** Optional explicit room ids for secondary trade zone (e.g. front press/counter or drying court). */
  readonly frontRooms?: readonly string[];
  /** The record behind this parcel (see pompeii-work-sources.ts). Every parcel has its own. */
  readonly source: string;
  /** True when the trade or its fittings are reconstructed, so the visible label says "(Reconstructed)". */
  readonly reconstructed?: boolean;
}

type WorkBase = Omit<PompeiiWorkSpec, "source" | "reconstructed">;

// All 9 excavated Pompeii fullonicae (P-LOD property.ttl CC BY). Fulling technique: Mau 1899 PD ch. XLVIII; Mau has no entry for any single Pompeian fullery.
const FULLONICAE: Readonly<Record<string, WorkBase>> = {
  "r1-i6-p7": {
    kind: "fullonica",
    title: "Fullonica of Stephanus",
    visit: "Fullonica of Stephanus (I.6.7): cloth press, atrium washing vat, rinsing basins and treading stalls",
    workRooms: ["q", "p", "e"],
    frontRooms: ["b", "a"],
  },
  "r6-i8-p21": {
    kind: "fullonica",
    title: "Fullonica of L. Veranius Hypsaeus",
    visit: "Fullonica of L. Veranius Hypsaeus (VI.8.21): fulling court with rinsing basins, saltus and cloth press",
    workRooms: ["33", "31"],
    frontRooms: ["35", "34"],
  },
  "r7-i2-p11": {
    kind: "fullonica",
    title: "Fullonica piccola",
    visit: "Fullonica piccola (VII.2.11): stepped rinsing basins, treading stalls, press and drying court",
    workRooms: ["l", "b"],
    frontRooms: ["a"],
  },
  "r7-i2-p41": {
    kind: "fullonica",
    title: "Fullonica of Macerio",
    visit: "Fullonica of Macerio (VII.2.41): fulling basins, treading stalls, cloth press and drying space",
    workRooms: ["a"],
    frontRooms: ["b"],
  },
  "r1-i3-p15": {
    kind: "fullonica",
    title: "Fullonica of Sestius Venustus",
    visit: "Fullonica of Sestius Venustus (I.3.15): treading stalls, rinsing basins, press and drying poles",
    workRooms: ["b", "a"],
    frontRooms: ["1"],
  },
  "r1-i4-p26": {
    kind: "fullonica",
    title: "Fullonica of Dionysius",
    visit: "Fullonica of Dionysius (I.4.26): fulling stalls, rinsing vats, cloth press and drying rack",
    workRooms: ["c", "b"],
    frontRooms: ["a"],
  },
  "r1-i4-p7": {
    kind: "fullonica",
    title: "Fullonica of Passaratus and Maenianus",
    visit: "Fullonica of Passaratus and Maenianus (I.4.7): rinsing basins, treading stalls and cloth press",
    workRooms: ["b", "a"],
    frontRooms: ["c"],
  },
  "r6-i15-p3": {
    kind: "fullonica",
    title: "Fullonica of Mustius",
    visit: "Fullonica of Mustius (VI.15.3): fulling treading stalls, rinsing basins, press and drying space",
    workRooms: ["n", "p"],
    frontRooms: ["o"],
  },
  "r6-i16-p3": {
    kind: "fullonica",
    title: "Fullonica of Manius Salarius Crocus",
    visit: "Fullonica of Manius Salarius Crocus (VI.16.3): rinsing vats, saltus stalls, press and drying court",
    workRooms: ["3", "2"],
    frontRooms: ["1"],
  },
};

// Recorded-trade Pompeii workshops (P-LOD property.ttl CC BY). Each parcel has its own source in pompeii-work-sources.ts; Mau 1899 ch. XLVIII covers only fullers and tanners.
const TRADE_WORKSHOPS: Readonly<Record<string, WorkBase>> = {
  // Tannery
  "r1-i5-p2": {
    kind: "tannery",
    title: "Conceria (Tannery of M. Vesonius Primus)",
    visit: "Pompeian tannery (I.5.2): 15 circular sunken masonry tanning vats, soaking basins and hide racks",
    workRooms: ["h", "m"],
    frontRooms: ["a", "d"],
  },
  // Dyers (officinae tinctoriae / coactiliariae)
  "r9-i3-p16": {
    kind: "dyer",
    title: "Officina tinctoria of C. Tettius Faustus",
    visit: "Roman dye workshop (IX.3.16): masonry lead-cauldron dye furnaces, rinsing basin and wool drying poles",
    workRooms: ["a", "b"],
  },
  "r8-i4-p1": {
    kind: "dyer",
    title: "Officina tinctoria (VIII.4.1)",
    visit: "Roman dye workshop (VIII.4.1): lead-cauldron masonry furnaces, rinsing trough and drying poles",
    workRooms: ["a", "f"],
  },
  "r5-i1-p4": {
    kind: "dyer",
    title: "Officina tinctoria (V.1.4)",
    visit: "Roman dye workshop (V.1.4): masonry dye boilers, rinsing vats and dyed cloth racks",
  },
  "r5-i1-p5": {
    kind: "dyer",
    title: "Officina tinctoria (V.1.5)",
    visit: "Roman dye workshop (V.1.5): masonry dye boilers, rinsing vats and dyed cloth racks",
  },
  "r9-i7-p1": {
    kind: "dyer",
    title: "Officina coactiliaria of Verecundus (IX.7.1)",
    visit: "Felt and dye workshop (IX.7.1): masonry boiling cauldrons, felt-working bench and wool drying poles",
  },
  "r9-i7-p2": {
    kind: "dyer",
    title: "Officina tinctoria of Verecundus (IX.7.2)",
    visit: "Dye and felt workshop (IX.7.2): lead-cauldron masonry furnaces and wool drying poles",
  },
  "r9-i7-p7": {
    kind: "dyer",
    title: "Officina coactiliaria of Verecundus (IX.7.7)",
    visit: "Felt-maker and dye workshop (IX.7.7): boiling cauldrons, beating bench and drying racks",
  },
  "r7-i14-p15": {
    kind: "dyer",
    title: "Officina tinctoria (VII.14.15)",
    visit: "Roman dye workshop (VII.14.15): masonry lead-cauldron furnaces and rinsing basin",
  },
  // Smiths & metalworkers (faber ferrarius / aerarius)
  "r6-i3-p10": {
    kind: "smith",
    title: "Officina ferraria (VI.3.10)",
    visit: "Roman blacksmith workshop (VI.3.10): brick forge hearth, anvil block, quenching trough and tongs",
    workRooms: ["1", "8"],
  },
  "r1-i6-p3": {
    kind: "smith",
    title: "Officina of Verus (Faber Aerarius, I.6.3)",
    visit: "Bronze-smith and surveyor workshop of Verus (I.6.3): forge hearth, anvil, crucible bench and bronze vessels",
    workRooms: ["a", "b"],
  },
  "r6-i13-p6": {
    kind: "smith",
    title: "Casa del focolare di ferro (VI.13.6)",
    visit: "Domus with iron-hearth metalworking workshop (VI.13.6)",
    workRooms: ["6", "9"],
  },
  "r1-i6-p6": {
    kind: "smith",
    title: "Officina of Ingenuus (I.6.6)",
    visit: "Roman metal craft workshop (I.6.6): brick hearth, anvil block and timber workbench",
  },
  // Gem cutters, fine moulds & silversmiths
  "r7-i4-p62": {
    kind: "gem-cutter",
    title: "Casa delle forme (VII.4.62)",
    visit: "Domus and fine-craft mould & gem workshop (VII.4.62): lapidary bow-drill bench, moulds and crucible brazier",
    workRooms: ["16", "11"],
  },
  "r6-i7-p20": {
    kind: "gem-cutter",
    title: "Casa dei vasi d'argento (VI.7.20)",
    visit: "Domus and silversmith & gem-engraving workshop (VI.7.20): chasing bench, bow-drill wheel and crucible hearth",
  },
  "r7-i14-p5": {
    kind: "gem-cutter",
    title: "Casa del banchiere (VII.14.5)",
    visit: "Domus and fine-craft workshop (VII.14.5): engraving bench, scales and crucible brazier",
  },
  // Lamp makers & potters (officinae lucernariae / figlinae)
  "r1-i20-p5": {
    kind: "lamp-maker",
    title: "Officina lucernaria (I.20.5)",
    visit: "Roman lamp-maker and pottery workshop (I.20.5): brick updraft kiln, potter's wheel and terracotta lamp racks",
    workRooms: ["2", "5"],
  },
  "r9-i2-p11": {
    kind: "lamp-maker",
    title: "Officina I Attiorum (IX.2.11)",
    visit: "Roman terracotta lamp and pottery workshop (IX.2.11): brick kiln, clay table and lamp racks",
  },
  "r9-i2-p12": {
    kind: "lamp-maker",
    title: "Officina II Attiorum (IX.2.12)",
    visit: "Roman terracotta lamp and pottery workshop (IX.2.12): brick kiln, settling vat and lamp shelves",
  },
  "r1-i8-p13": {
    kind: "lamp-maker",
    title: "Officina of A. Granius Romanus (I.8.13)",
    visit: "Domus and pottery/lamp workshop (I.8.13): updraft brick kiln, clay table and terracotta lamps",
  },
  // Oil presses (officinae oleariae / torcularia)
  "r7-i4-p24": {
    kind: "oil-press",
    title: "Oil Press of Sex. Numisius Iucundus",
    visit: "Officina olearia (VII.4.24): rotary basalt olive crusher (trapetum), lever press (torcularium) and oil dolia",
    workRooms: ["1", "7"],
  },
  "r9-i1-p3": {
    kind: "oil-press",
    title: "Officina olearia (IX.1.3)",
    visit: "Roman oil press and merchant workshop (IX.1.3): lever press, basalt olive mill and sunken dolia",
  },
  // Sculptor / marble cutter (marmorarius)
  "r8-i7-p24": {
    kind: "sculptor",
    title: "Officina del marmorajo (VIII.7.24)",
    visit: "Sculptor's house and marble workshop (VIII.7.24): rough Luna marble blocks, carving trestle and chisels",
    workRooms: ["17", "16", "5a"],
  },
  // Sign painters, soap makers & stationers
  "r1-i7-p16": {
    kind: "painter",
    title: "Officina degli scrittori murali (I.7.16)",
    visit: "Sign-painters' workshop (I.7.16): red/ochre pigment jars, lime buckets, brushes and work trestle",
  },
  "r6-i1-p14": {
    kind: "soap",
    title: "Officina saponaria (VI.1.14)",
    visit: "Roman soap-boiling workshop (VI.1.14): masonry boiling cauldrons, lime/tallow vats and amphorae",
  },
  "r7-i9-p44": {
    kind: "soap",
    title: "Officina saponaria (VII.9.44)",
    visit: "Roman soap-maker's workshop (VII.9.44): boiling vat, hearth and tallow/ash jars",
  },
  "r1-i2-p24": {
    kind: "scribe",
    title: "Officina libraria (I.2.24)",
    visit: "Stationers' and scribes' workshop (I.2.24): papyrus tables, scroll capsae and ink pots",
  },
};

// Suburban Baths, Sarno Baths, Republican Baths, and attested private domus balnea.
const HOUSE_PLOT_BATHS: Readonly<Record<string, WorkBase>> = {
  "r7-i16-pa": {
    kind: "suburban-baths",
    title: "Suburban Baths (Terme Suburbane)",
    visit: "Suburban Baths outside Porta Marina (VII.16.a, reconstructed AD 79 bath suite; neutral plaster)",
  },
  "r8-i2-p21": {
    kind: "sarno-baths",
    title: "Sarno Baths & Domus of L. Aelius Magnus",
    visit: "Sarno Baths complex (VIII.2.17-21): upper domus above cliff-terrace apodyterium, frigidarium, tepidarium and caldarium",
    workRooms: ["k", "j", "m", "n"],
  },
  "r8-i5-p36": {
    kind: "republican-baths",
    title: "Republican Baths (VIII.5.36)",
    visit: "Republican Baths (VIII.5.36): early Pompeian bath suite with apodyterium, frigidarium, tepidarium and caldarium",
    workRooms: ["10", "13", "14", "6"],
  },
  "r2-i4-p3": {
    kind: "private-bath",
    title: "Praedia of Julia Felix (Balneum Venerium)",
    visit: "Praedia of Julia Felix (II.4.3-6): estate domus with its Balneum Venerium private bath suite",
    workRooms: ["1", "3", "24", "39"],
  },
  "r1-i10-p4": {
    kind: "private-bath",
    title: "House of the Menander",
    visit: "House of the Menander (I.10.4): aristocratic domus with excavated private balneum suite",
    workRooms: ["46", "41"],
  },
  "r1-i6-p2": {
    kind: "private-bath",
    title: "Casa del Criptoportico (I.6.2)",
    visit: "House of the Cryptoporticus (I.6.2): domus with private balneum bath wing",
    workRooms: ["15", "10"],
  },
  "r5-i2-pi": {
    kind: "private-bath",
    title: "House of the Silver Wedding (V.2.i)",
    visit: "House of the Silver Wedding (V.2.i): aristocratic domus with excavated private bath suite",
    workRooms: ["2", "v"],
  },
  "r6-i11-p10": {
    kind: "private-bath",
    title: "House of the Labyrinth (VI.11.10)",
    visit: "House of the Labyrinth (VI.11.10): double-atrium domus with private balneum bath suite",
    workRooms: ["40", "43"],
  },
};

// Food trade (bakeries, bars, inns, brothels) is owned by wave 2. Decided by type, never by a list of parcel ids.
const FOOD_TRADE_NAME = /pistrin|panific|bak(e|ing)|boulang|forn[oi]\b|\bmill\b|caupon|popin|thermopol|osteria|hospit|inn\b|lupanar|brothel/i;

function ownedByFoodTrade(plan: PompeiiHouse, b?: MapBuilding): boolean {
  return POMPEII_BAKERIES.has(plan.id) || POMPEII_BARS.has(plan.id) || !!plan.special
    || plan.rooms.some((r) => r.use === "bakery") || FOOD_TRADE_NAME.test(b?.name ?? "");
}

/** Returns the wave-3 work/fullonica/bath spec for a house-plot id, or undefined for regular domus / wave-2 venues. */
export function pompeiiWorkSpecById(id: string): PompeiiWorkSpec | undefined {
  const base = FULLONICAE[id] ?? TRADE_WORKSHOPS[id] ?? HOUSE_PLOT_BATHS[id];
  const src = WORK_SOURCES[id];
  return base && src ? { ...base, ...src } : undefined;
}

/** Resolves a house-plot building to its AD 79 work/fullonica/bath spec (including generic `works` officinae). */
export function pompeiiWorkSpec(plan: PompeiiHouse, b?: MapBuilding): PompeiiWorkSpec | undefined {
  const known = pompeiiWorkSpecById(plan.id);
  if (known) return known;
  if (ownedByFoodTrade(plan, b)) return undefined;
  if (b?.use === "works") {
    return {
      kind: "craft",
      title: b.name && !b.name.endsWith("\\") ? b.name : "Officina (Reconstructed)",
      visit: plan.domus ? "Roman domus and craft officina (reconstructed)" : "Roman craft workshop (officina, reconstructed)",
      ...GENERIC_WORK_SOURCE,
    };
  }
  return undefined;
}

export const ALL_FULLONICA_IDS: ReadonlySet<string> = new Set(Object.keys(FULLONICAE));
export const ALL_TRADE_WORKSHOP_IDS: ReadonlySet<string> = new Set(Object.keys(TRADE_WORKSHOPS));
export const ALL_HOUSE_BATH_IDS: ReadonlySet<string> = new Set(Object.keys(HOUSE_PLOT_BATHS));

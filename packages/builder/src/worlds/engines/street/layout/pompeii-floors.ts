// The floors of Pompeian houses in AD 79 by room and by the means of the house. Five kinds, as the record has them:
// opus signinum (crushed brick in mortar), tessellated (plain black and white tesserae), mosaic (coloured or figured),
// opus sectile (cut pieces of coloured stone) and beaten earth. `attested` rows cite Mau 1899 (Pompeii, Its Life and Art,
// Kelsey transl., Project Gutenberg #42715) by chapter; every other floor is `reconstructed` from the room's use and the
// house's tier, which is what a Pompeian house of that rank usually had, not a survey of that room.
import { ancientPaint, type Material } from "../../../shared/layout/index.ts";
import type { HouseRoom, RoomUse } from "./ancient-house-plan.ts";
import type { PompeiiHouse } from "./pompeii-house-plan.ts";

export type FloorKind = "signinum" | "tessellated" | "mosaic" | "sectile" | "earth";
export type FloorTier = "grand" | "rich" | "modest" | "shop";

const PAINT: Readonly<Record<FloorKind | "slate", Material>> = {
  signinum: ancientPaint("cocciopesto", "#b58670"), tessellated: ancientPaint("tesserae", "#ede0c9"), mosaic: ancientPaint("tesserae", "#d6c39a"),
  sectile: ancientPaint("sectile", "#a89580"), earth: ancientPaint("plaster", "#8d7455"), slate: ancientPaint("tesserae", "#392e26"),
};
export const floorMaterial = (kind: FloorKind): Material => PAINT[kind];

/** An excavated floor. Fields follow the archaeology record: object, context, date, location, material, source, uncertainty. */
export interface FloorRecord {
  plot: string;
  room: string;
  kind: FloorKind;
  // The pieces are dark slate (a tessellated floor in black).
  slate?: boolean;
  status: "attested";
  object: string;
  context: string;
  date: string;
  material: string;
  surviving: string;
  repairs: string;
  source: string;
  uncertainty: string;
}

const MAU = "Mau 1899, ch. ";
export const floorRecords: readonly FloorRecord[] = [
  { plot: "r6-i12-p2", room: "26", kind: "sectile", status: "attested", object: "floor of the fauces, small triangular pieces of marble and slate in red, yellow, green, white and black",
    context: "House of the Faun, entrance passage", date: "Tufa period, kept to AD 79", material: "marble and slate", surviving: "in place",
    repairs: "none recorded", source: MAU + "XXXVI (the house of the Faun)", uncertainty: "the principal fauces is taken as P-LOD space 26; the mosaic border with tragic masks at its inner end is not modelled" },
  { plot: "r6-i12-p2", room: "27", kind: "tessellated", slate: true, status: "attested", object: "floor of the Tuscan atrium paved with small pieces of dark slate; the impluvium lined with coloured marble pieces",
    context: "House of the Faun, atrium", date: "Tufa period", material: "slate", surviving: "in place", repairs: "none recorded",
    source: MAU + "XXXVI and XXXIII (slate in the floor of the atrium)", uncertainty: "the impluvium's own lining is drawn by the house kit, not here" },
  { plot: "r6-i12-p2", room: "33", kind: "tessellated", status: "attested", object: "tablinum floor of white mosaic with a rectangular panel of black, white and green lozenges",
    context: "House of the Faun, tablinum", date: "Tufa period", material: "tesserae and cut stone", surviving: "in place", repairs: "none recorded",
    source: MAU + "XXXVI", uncertainty: "the lozenge panel is not drawn; the white field is" },
  { plot: "r6-i12-p2", room: "29", kind: "mosaic", status: "attested", object: "a mosaic picture in the floor of each ala", context: "House of the Faun, ala", date: "Tufa period",
    material: "tesserae", surviving: "in place or in Naples", repairs: "none recorded", source: MAU + "XXXVI", uncertainty: "the picture subject is not modelled; ala 30 follows" },
  { plot: "r6-i12-p2", room: "30", kind: "mosaic", status: "attested", object: "a mosaic picture in the floor of each ala", context: "House of the Faun, ala", date: "Tufa period",
    material: "tesserae", surviving: "in place or in Naples", repairs: "none recorded", source: MAU + "XXXVI", uncertainty: "the picture subject is not modelled" },
  { plot: "r6-i12-p2", room: "37", kind: "mosaic", status: "attested", object: "the Alexander mosaic filling almost the whole floor of the exedra; Nile creatures between its columns",
    context: "House of the Faun, exedra (space 37)", date: "late 2nd century BC", material: "tesserae", surviving: "found in place, now in Naples",
    repairs: "none recorded", source: MAU + "XXXVI (the battle of Alexander and Darius, Fig. 142)", uncertainty: "the picture itself is bound by the paintings kit, this is its ground" },
  ...["1", "3", "8", "15"].map((room): FloorRecord => ({ plot: "r6-i8-p5", room, kind: "tessellated", status: "attested",
    object: room === "1" ? "black and white mosaic of a chained dog with 'cave canem' behind the front door" : "black and white mosaic floor",
    context: "House of the Tragic Poet, " + ({ "1": "fauces", "3": "atrium", "8": "tablinum", "15": "dining room on the peristyle" } as Record<string, string>)[room],
    date: "Roman, last years before AD 79", material: "black and white tesserae", surviving: room === "1" ? "the dog panel is in Naples; the house keeps a copy" : "in place",
    repairs: "none recorded", source: MAU + "XL (the house of the Tragic Poet)", uncertainty: "room numbers are the plan's; the other rooms are reconstructed signinum" })),
];

// By use and tier: the floor a house of that rank had in that room (reconstructed, Mau ch. XXXIII on the kinds of floor).
const GRAND: Partial<Record<RoomUse, FloorKind>> = { fauces: "sectile", atrium: "tessellated", tablinum: "mosaic", ala: "mosaic", triclinium: "mosaic",
  cubiculum: "tessellated", peristyle: "signinum", corridor: "signinum", kitchen: "earth" };
const RICH: Partial<Record<RoomUse, FloorKind>> = { fauces: "tessellated", atrium: "tessellated", tablinum: "mosaic", ala: "tessellated", triclinium: "mosaic",
  cubiculum: "signinum", peristyle: "signinum", corridor: "signinum", kitchen: "earth" };
const MODEST: Partial<Record<RoomUse, FloorKind>> = { fauces: "signinum", atrium: "signinum", tablinum: "signinum", ala: "signinum", triclinium: "signinum",
  cubiculum: "signinum", peristyle: "signinum", corridor: "earth", kitchen: "earth" };
const TIERS: Readonly<Record<Exclude<FloorTier, "shop">, Partial<Record<RoomUse, FloorKind>>>> = { grand: GRAND, rich: RICH, modest: MODEST };
// Shops, stores and service rooms of every house: beaten earth, the working floor (reconstructed).
const SERVICE: ReadonlySet<RoomUse> = new Set(["taberna", "shop", "store", "latrine", "stairs", "bakery", "room"]);

export function floorTier(plan: Pick<PompeiiHouse, "special" | "rooms">): FloorTier {
  if (plan.special === "faun") return "grand";
  const has = (use: RoomUse): boolean => plan.rooms.some((r) => r.use === use);
  if (plan.special === "poet" || (has("atrium") && has("peristyle"))) return "rich";
  return has("atrium") ? "modest" : "shop";
}

/** The kind of floor of a room of a house, and whether it is attested. Gardens keep their own ground. */
export function floorOf(plan: Pick<PompeiiHouse, "id" | "special" | "rooms">, room: Pick<HouseRoom, "id" | "use">):
  { kind: FloorKind; slate: boolean; record?: FloorRecord } | undefined {
  const record = floorRecords.find((r) => r.plot === plan.id && r.room === room.id);
  if (record) return { kind: record.kind, slate: !!record.slate, record };
  if (room.use === "garden") return undefined;
  const tier = floorTier(plan);
  const kind = SERVICE.has(room.use) || tier === "shop" ? "earth" : TIERS[tier][room.use] ?? "signinum";
  return { kind, slate: false };
}

/** Floor materials keyed `<plot>/<room>/floor` for the house kit. */
export function houseFloors(plan: Pick<PompeiiHouse, "id" | "special" | "rooms">): Record<string, Material> {
  const out: Record<string, Material> = {};
  for (const room of plan.rooms) {
    if (room.upper) continue;
    const floor = floorOf(plan, room);
    if (floor) out[`${plan.id}/${room.id}/floor`] = floor.slate ? PAINT.slate : PAINT[floor.kind];
  }
  return out;
}

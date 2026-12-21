// AD 79 Roman venue room programs and period floor finishes for shared layout geometry.
// Pure layout data (zero three.js, zero city names): keeps Roman commercial, craft, sacred,
// bath, civic and spectacle places on their real venue types instead of generic "Office 1".
import type { Person } from "@noopolis/model";
import type { FloorRoom } from "./city-layout-types.ts";
import type { InteriorFinish, InteriorPlace, PlanRoom } from "./interior-types.ts";

export type RomanVenueType =
  | "lupanar"
  | "pistrinum"
  | "fullonica"
  | "oil-press"
  | "castellum"
  | "palaestra"
  | "hospitium"
  | "thermopolium"
  | "horreum"
  | "taberna"
  | "officina"
  | "bath-service"
  | "sacrarium"
  | "postscaenium"
  | "spoliarium"
  | "watch-post"
  | "guild-hall"
  | "mensa-ponderaria"
  | "argentaria"
  | "council"
  | "tribunal"
  | "archive"
  | "classroom";

export type RomanRoomType =
  | RomanVenueType
  | "cella"
  | "lupanar-cell"
  | "watch-tower"
  | "open-lot"
  | "open-sanctuary"
  | "open-tribunal"
  | "open-guild"
  | "open-market"
  | "open-council"
  | "open-assembly"
  | "open-horreum"
  | "open-measures"
  | "open-watch"
  | "open-civic";

const ROMAN_ROOM_TYPES = new Set<string>([
  "lupanar", "lupanar-cell", "pistrinum", "fullonica", "oil-press", "castellum", "palaestra",
  "hospitium", "thermopolium", "horreum", "taberna", "officina", "bath-service", "sacrarium",
  "cella", "postscaenium", "spoliarium", "watch-post", "watch-tower", "open-lot", "guild-hall",
  "mensa-ponderaria", "argentaria",
  "open-sanctuary", "open-tribunal", "open-guild", "open-market", "open-council", "open-assembly",
  "open-horreum", "open-measures", "open-watch", "open-civic",
]);

const CIVIC_DESK_VENUES = new Set<RomanVenueType>(["council", "tribunal", "archive", "classroom"]);
const ROMAN_STAFF = 6;

const VENUE_ROOM_LABELS: Readonly<Record<RomanVenueType, string>> = {
  lupanar: "Cellae & Corridor",
  pistrinum: "Kneading & Mill Court",
  fullonica: "Fulling Workshop",
  "oil-press": "Pressing Room",
  castellum: "Distribution Chamber",
  palaestra: "Training Portico",
  hospitium: "Guest Hall",
  thermopolium: "Thermopolium Counter",
  horreum: "Grain Store",
  taberna: "Taberna",
  officina: "Officina",
  "bath-service": "Bath Attendants",
  sacrarium: "Sacrarium",
  postscaenium: "Postscaenium",
  spoliarium: "Spoliarium",
  "watch-post": "Custodes Post",
  "guild-hall": "Cloth Inspection Hall",
  "mensa-ponderaria": "Measures Recess",
  argentaria: "Argentaria Counter",
  council: "Curia Chamber",
  tribunal: "Tribunal Hall",
  archive: "Tabularium",
  classroom: "Ludus",
};

/** Whether a room type is a Roman venue or specialized ancient room that seats everyone given. */
export const isRomanVenueRoom = (type: string | undefined): boolean => !!type && ROMAN_ROOM_TYPES.has(type);

/** Whether a Roman venue legitimately uses civic writing tables / administrative desks. */
export const isRomanDeskVenue = (venue: RomanVenueType | undefined): boolean => !!venue && CIVIC_DESK_VENUES.has(venue);

/** Resolves a Roman non-house place to its authentic venue type from its use and name. */
export function romanVenueType(use: string | undefined, name?: string | undefined): RomanVenueType | undefined {
  const u = (use ?? "").trim().toLowerCase();
  const n = (name ?? "").trim().toLowerCase();
  if (u === "hospitium" || /hospitium|diversorium|elephant\s*inn|\binn\b|statio\s+(?:of\s+the\s+)?mulion/.test(n)) return "hospitium";
  if (u === "lupanar" || /\blupanar\b/.test(n)) return "lupanar";
  if (u === "bakery" || /bakery|pistrin|panific|\bforno\b/.test(n)) return "pistrinum";
  if (u === "fullonica" || u === "textiles" || /fullonic/.test(n)) return "fullonica";
  if (/oil\s*press|olearia|torcular|pressorio/.test(n)) return "oil-press";
  if (/castellum/.test(n)) return "castellum";
  if (u === "school") return "classroom";
  if (u === "palaestra" || /palaestra|quadriporticus|\bludus\s*(?:magnus|gladiat)|gladiator/.test(n)) return "palaestra";
  if (/mensa\s*ponderaria/.test(n)) return "mensa-ponderaria";
  if (u === "thermopolium" || u === "cafe" || u === "bar" || u === "restaurant" || /thermopol|caupon|popin|osteri|tavern/.test(n)) {
    return "thermopolium";
  }
  if (u === "granary" || /holitorium|horre/.test(n)) return "horreum";
  if (u === "museum" || /eumachia/.test(n)) return "guild-hall";
  if (u === "baths" || /thermae|balne/.test(n)) return "bath-service";
  if (u === "temple" || u === "church" || /temple|sanctuary|lares|jupiter|apollo|venus|vespasian|fortuna|isis/.test(n)) return "sacrarium";
  if (u === "stadium" || /amphitheat|circus/.test(n)) return "spoliarium";
  if (u === "theater" || u === "cinema" || /theatre|theater|odeon/.test(n)) return "postscaenium";
  if (u === "fire-station" || u === "police" || /custod|vigil|watch|porta\b|gate/.test(n)) return "watch-post";
  if (u === "market" || u === "shop" || u === "grocery" || u === "pharmacy" || u === "mall" || u === "taberna") return "taberna";
  if (u === "workshop" || u === "works" || u === "depot") return "officina";
  if (u === "bank") return "argentaria";
  if (u === "courthouse") return "tribunal";
  if (u === "city-hall") return "council";
  if (u === "archive") return "archive";
  if (u === "school") return "classroom";
  return undefined;
}

/** Builds period floor rooms for a Roman non-house place, keeping staff seated in its real venue type. */
export function romanVenueRooms(use: string | undefined, name: string | undefined, members: readonly Person[]): FloorRoom[] | undefined {
  const venue = romanVenueType(use, name);
  if (!venue) return undefined;
  const label = VENUE_ROOM_LABELS[venue];
  const rooms: FloorRoom[] = [];
  const total = Math.max(1, Math.ceil(members.length / ROMAN_STAFF));
  for (let i = 0; i < total; i++) {
    rooms.push({
      type: venue,
      name: total > 1 ? `${label} ${i + 1}` : label,
      people: members.slice(i * ROMAN_STAFF, (i + 1) * ROMAN_STAFF),
    });
  }
  return rooms;
}

// Period floor materials by Roman room type (cocciopesto, travertine, marble, sand, basalt, packed earth).
const ROMAN_FLOOR_COLORS: Readonly<Record<string, string>> = {
  // Marble / travertine / opus sectile (temples, civic halls, baths) [excavated]
  nave: "#e4dccb",
  cella: "#e4dccb",
  sacrarium: "#e4dccb",
  chapel: "#ded5c2",
  council: "#e2d9c6",
  tribunal: "#e2d9c6",
  meeting: "#ded5c2",
  reception: "#d8ceb8",
  archive: "#d4c8b0",
  office: "#d4c8b0",
  "spare-office": "#d4c8b0",
  "guild-hall": "#dfd6c4",
  "mensa-ponderaria": "#d8ceb8",
  argentaria: "#dcd2be",
  bath: "#dcd4c4",
  "bath-service": "#cfc5b1",
  // Packed arena sand (palaestrae, exercise courts) [excavated]
  palaestra: "#cfb98f",
  // Basalt slabs / volcanic paving (mill courts, gates, stables) [excavated]
  pistrinum: "#847a6c",
  // Waterproof pink hydraulic cocciopesto (fullonicae, castellum, thermopolia, lupanar, tabernae) [excavated]
  fullonica: "#c49280",
  castellum: "#c49280",
  thermopolium: "#b8846c",
  cafe: "#b8846c",
  lupanar: "#b58670",
  "lupanar-cell": "#b58670",
  taberna: "#b4866c",
  "shop-floor": "#b4866c",
  officina: "#a68a70",
  "oil-press": "#a4866c",
  workshop: "#a4866c",
  hospitium: "#b68c72",
  horreum: "#b29a7c",
  kitchen: "#a48a72",
  storage: "#b0967c",
  postscaenium: "#c6b89e",
  spoliarium: "#baa88e",
  "watch-post": "#9e8e78",
  passage: "#cfc5b1",
  classroom: "#cfc2a8",
  // Packed earth / dressed tuff (wall towers and open lots) [excavated]
  "watch-tower": "#a4947e",
  "open-lot": "#a89a82",
  "open-sanctuary": "#e0d7c4",
  "open-tribunal": "#c0937d",
  "open-guild": "#c49b84",
  "open-market": "#b88d76",
  "open-council": "#e2dac8",
  "open-assembly": "#d6cbb6",
  "open-horreum": "#b88d76",
  "open-measures": "#d6cbb6",
  "open-watch": "#b88d76",
  "open-civic": "#ddd5c4",
  // Domestic cocciopesto / terracotta screed fallback
  living: "#b87a58",
  bedroom: "#c29874",
  breakroom: "#c4a886",
};

/** Period-accurate AD 79 floor colour for any Roman room (never modern mint office carpet). */
export function romanFloorColor(place: InteriorPlace, room: PlanRoom, finish: InteriorFinish | undefined): string {
  const type = room.type ?? "";
  const key = (room.name ?? "").toLowerCase();
  // Respect an explicit domus or landmark finish when the finish actually defines this room type,
  // unless a specific excavated material overrides it (e.g. arena sand, basalt mill court, pink cocciopesto).
  if (key.includes("palaestra") || key.includes("exercise") || key.includes("training") || key.includes("arena")) return "#cfb98f";
  if (key.includes("mill") || key.includes("gate") || key.includes("carriageway")) return "#7a7268";
  if (key.includes("fulling") || key.includes("rinsing") || key.includes("settling") || key.includes("sluice")) return "#c49280";
  if (key.includes("ruin") || key.includes("open") || key.includes("rampart")) return "#a89a82";
  if (place.kind === "house" && finish?.floors?.[type]) return finish.floors[type]!;
  if (ROMAN_FLOOR_COLORS[type]) return ROMAN_FLOOR_COLORS[type]!;
  if (finish?.floors?.[type]) return finish.floors[type]!;
  return "#c4a886";
}

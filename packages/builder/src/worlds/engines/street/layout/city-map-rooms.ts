// The rooms a place or an opened map building leaves free on its floors, furnished as its use suggests: flats in a
// home, chapels in a church, stock rooms over a shop, stores in works, classrooms in a school, and offices, meeting
// rooms, archives and break rooms anywhere else.
import type { StreetRoom } from "./street-scene.ts";

export const room = (type: string, name: string, share?: number): StreetRoom => ({ type, name, people: [], ...(share && { share }) });

const FLAT: readonly [string, string][] = [["living", "Living room"], ["kitchen", "Kitchen"], ["bedroom", "Bedroom"], ["bath", "Bathroom"]];
const OFFICE: readonly [string, string][] = [["spare-office", "Offices"], ["spare-office", "Offices"], ["meeting", "Meeting room"],
  ["archive", "Archive"], ["spare-office", "Offices"], ["breakroom", "Break room"]];
const ANCIENT_HOME: readonly [string, string][] = [["living", "Atrium"], ["kitchen", "Culina"], ["bedroom", "Cubiculum"], ["storage", "Cella"]];
const ANCIENT_CIVIC: readonly [string, string][] = [["archive", "Tabularium"], ["meeting", "Exedra"], ["storage", "Apotheca"], ["reception", "Vestibulum"]];

const pick = (list: readonly [string, string][], n: number): StreetRoom => room(...list[n % list.length]!);

const MODERN_ROOM_RE = /^(?:office\s+\d+|offices|meeting room|break room|staff room|station offices|nave|burgerzaal)$/i;

/** Replaces generic modern room names (such as "Office 1", "Nave", "Burgerzaal") with period Roman room names. */
export function romanStaffRooms(own: readonly (readonly StreetRoom[])[], fallback = "Tabularium"): StreetRoom[] {
  return own.flat().map((r) => (MODERN_ROOM_RE.test(r.name.trim()) ? { ...r, name: fallback } : r));
}

/** The room in cell `slot` of floor `floor` that a building of this use and kind leaves free. */
export function spareRoom(use: string, kind: string, floor: number, slot: number, ancient = false): StreetRoom {
  if (ancient) {
    if (kind === "house" || use === "house") return pick(ANCIENT_HOME, slot);
    switch (use) {
      case "church": case "temple": return slot % 3 === 1 ? room("storage", "Sacrarium") : room("chapel", "Aedicula");
      case "shop": case "market": case "cafe": return room("storage", slot % 2 ? "Cella Vinaria" : "Taberna");
      case "works": case "workshop": case "depot": return room("storage", slot % 2 ? "Horreum" : "Officina");
      case "ruin": return room("storage", "Ruins");
      default: return pick(ANCIENT_CIVIC, floor + slot);
    }
  }
  if (kind === "house" || use === "house" || use === "houseboat") return pick(FLAT, slot);
  switch (use) {
    case "church": case "temple": return slot % 3 === 1 ? room("storage", "Sacristy") : room("chapel", "Chapel");
    case "school": return slot % 4 === 3 ? room("storage", "Store room") : room("classroom", "Classroom");
    case "grocery": return floor < 1 ? room("grocery-aisles", "Aisles") : pick(FLAT, slot);
    case "shop": case "market": return floor < 2 ? room("storage", "Stock room") : pick(FLAT, slot);
    case "works": case "workshop": case "depot": return room("storage", slot % 2 ? "Stores" : "Storage");
    case "station": return slot % 2 ? room("breakroom", "Staff room") : room("spare-office", "Station offices");
    case "ruin": return room("storage", "Ruins");
    default: return pick(OFFICE, floor + slot);
  }
}

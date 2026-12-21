// Classical Roman interiors for civic, commercial, religious, bath, spectacle and workplace rooms on real footprints.
// Pure layout geometry (zero three.js, zero city names, zero interior-kit fixtures, zero modern desks or appliances).
import type { Person } from "@noopolis/model";
import { along } from "./hall-interiors.ts";
import type { InteriorPlace, InteriorSeat, PlanRoom } from "./interior-types.ts";
import { FLOOR, type Area, type PlanFurnished } from "./plan-furnish-home.ts";
import { romanWorkstation } from "./roman-interiors.ts";
import { isRomanDeskVenue, romanVenueType, type RomanVenueType } from "./roman-venue-programs.ts";
import {
  romanBathRoom, romanBathService, romanCastellum, romanCellBedroom, romanGateOrWatch,
  romanGuildOrMeasures, romanHearthKitchen, romanHospitium, romanLupanar, romanOpenStation,
  romanPalaestra, romanPorticoPassage, romanSpectacleRoom, romanStorage,
} from "./roman-service-interiors.ts";
import {
  ROMAN_PALETTE as C, romanAmphora, romanBakery, romanBrazier, romanColumn, romanFullonica,
  romanOfficina, romanOilPress, romanTaberna, romanThermopolium, romanWorksYard,
} from "./roman-workplace-interiors.ts";
import { FACE_DOOR, staffAt } from "./venue-kit.ts";

export interface RomanDeskGrid {
  xs: number[];
  rows: number[];
  aisles: number[];
}

function seatAt(area: Area, people: readonly Person[], x: number, z: number, station: string): InteriorSeat[] {
  if (!people.length) return [];
  return staffAt({ x: 0, w: area.w, front: area.front }, people, [[x, z]], FACE_DOOR, station);
}

function romanArchive(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area;
  // [reconstructed] Wooden scroll cabinets (armaria) holding papyrus rolls and wax-tablet writing table.
  const xs = along(-w / 2 + 0.95, w / 2 - 0.95, 1.85);
  for (const x of xs.length ? xs : [0]) {
    m.box(x, FLOOR, back + 0.34, 1.45, 1.48, 0.46, C.timber);
    for (const y of [0.36, 0.76, 1.14]) {
      m.box(x, FLOOR + y, back + 0.38, 1.28, 0.18, 0.34, C.linen);
    }
  }
  if (front - back >= 2.4) {
    const tz = Math.min(back + 1.85, front - 0.55);
    m.box(0, FLOOR, tz, Math.min(1.7, w - 1.1), 0.72, 0.76, C.wood);
    m.box(-0.28, FLOOR + 0.72, tz, 0.42, 0.08, 0.24, C.linen);
    m.box(0.32, FLOOR + 0.72, tz, 0.34, 0.05, 0.38, "#c2925c");
  }
  return seatAt(area, people, 0, Math.min(front - 0.35, back + 1.25), "Tabularium");
}

function romanTribunal(area: Area): void {
  const { m, w, back, front } = area;
  // [excavated] Marble magistrate dais + [reconstructed] curule seat and wooden council/litigant benches.
  const daisW = Math.max(1.4, Math.min(w - 1.0, 4.4));
  m.box(0, FLOOR, back + 0.52, daisW, 0.42, 0.86, C.marble);
  m.box(0, FLOOR + 0.42, back + 0.52, 0.64, 0.48, 0.56, C.wood);
  if (w >= 3.6) {
    romanColumn(m, -daisW / 2 - 0.25, back + 0.52, 2.0);
    romanColumn(m, daisW / 2 + 0.25, back + 0.52, 2.0);
  }
  romanBrazier(m, -Math.min(w / 2 - 0.5, 1.4), back + 1.45);
  for (const bz of along(back + 2.1, front - 0.45, 1.45)) {
    const bw = Math.max(0.8, Math.min(2.1, w / 2 - 0.85));
    for (const side of [-1, 1] as const) {
      m.box(side * (0.45 + bw / 2), FLOOR, bz, bw, 0.42, 0.44, C.wood);
    }
  }
}

function romanSanctuary(area: Area, isCella: boolean, people: readonly Person[]): InteriorSeat[] {
  const { m, w, d, back, front } = area;
  // [excavated] Marble slab paving, cult-statue pedestal, travertine sacrificial altar and flanking columns.
  m.ground(0, 0, Math.max(0.6, w - 0.16), Math.max(0.6, d - 0.16), FLOOR + 0.008, C.marble);
  m.box(0, FLOOR, back + 0.62, Math.min(isCella ? 2.2 : 1.7, w - 0.8), 0.68, 0.84, C.marble);
  m.box(0, FLOOR + 0.68, back + 0.62, 0.56, 1.32, 0.56, C.gold);
  const altZ = Math.min(back + 1.9, front - 0.48);
  m.box(0, FLOOR, altZ, 0.86, 0.72, 0.72, C.stone);
  m.box(0, FLOOR + 0.72, altZ, 0.98, 0.1, 0.84, C.marble);
  romanBrazier(m, 0, altZ);
  if (w >= 3.4) {
    for (const side of [-1, 1] as const) {
      romanColumn(m, side * (w / 2 - 0.45), back + 0.55, 2.0);
      if (isCella && front - back >= 3.6) romanColumn(m, side * (w / 2 - 0.45), front - 0.65, 2.0);
      else romanAmphora(m, side * (w / 2 - 0.5), front - 0.42, 0.95);
    }
  }
  return seatAt(area, people, 0, Math.min(front - 0.35, altZ + 0.75), "Sanctuary rite");
}

function romanReception(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area;
  const z = back + 0.85;
  m.box(0, FLOOR, z, Math.min(2.4, w - 1.0), 0.78, 0.62, C.stone);
  m.box(0, FLOOR + 0.78, z, Math.min(2.5, w - 0.9), 0.08, 0.68, C.marble);
  romanBrazier(m, -Math.min(w / 2 - 0.48, 1.5), z);
  romanAmphora(m, Math.min(w / 2 - 0.48, 1.5), z, 1.0);
  if (front - z > 1.5 && w >= 3.0) {
    for (const side of [-1, 1] as const) {
      m.box(side * (w / 2 - 0.42), FLOOR, (z + front) / 2, 0.46, 0.42, Math.min(1.8, front - z - 0.6), C.stone);
    }
  }
  return seatAt(area, people, 0, Math.min(front - 0.35, z + 0.72), "Vestibulum");
}

function romanBreakroom(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area;
  // [reconstructed] Three-couch triclinium / Roman dining room around a low marble mensa table.
  const deep = Math.max(1.4, front - back), cz = back + deep * 0.5;
  m.box(0, FLOOR, cz, 0.95, 0.48, 0.82, C.trim);
  m.box(0, FLOOR + 0.48, cz, 1.02, 0.08, 0.88, C.marble);
  if (w >= 3.0) {
    for (const side of [-1, 1] as const) {
      m.box(side * 1.08, FLOOR, cz, 0.56, 0.36, Math.min(1.5, deep - 0.6), C.wood);
      m.box(side * 1.08, FLOOR + 0.36, cz, 0.5, 0.12, Math.min(1.42, deep - 0.68), C.crimson);
    }
  }
  romanBrazier(m, -w / 2 + 0.45, back + 0.45);
  romanAmphora(m, w / 2 - 0.45, back + 0.45, 0.95);
  return seatAt(area, people, 0, Math.min(front - 0.35, cz + 0.75), "Triclinium");
}

function romanDesks(area: Area, place: InteriorPlace, room: PlanRoom, grid: RomanDeskGrid): InteriorSeat[] {
  const { m, w, back } = area;
  const { xs, rows } = grid;
  const use = place.use || "archive";
  const seats: InteriorSeat[] = [];
  // Only draw workstations for assigned people plus at most 2 spare stations (never pack a hall with rows of desks).
  const maxStations = Math.max(room.people.length, Math.min(2, xs.length * rows.length));
  let k = 0;
  for (const z of rows) {
    if (k >= maxStations) break;
    xs.forEach((x, j) => {
      if (k >= maxStations) return;
      const p = room.people[k++];
      if (!p) {
        romanWorkstation(m, x, z, use);
        return;
      }
      m.tag(p.id);
      const pose = romanWorkstation(m, x, z, use, p.role);
      m.tag(place.id);
      seats.push({ p, x, z: z - 0.74, at: [x, 0, z - 0.74], aisleX: grid.aisles[j]!, ...pose });
    });
  }
  if (w >= 3.2) romanAmphora(m, w / 2 - 0.42, back + 0.42, 0.9);
  return seats;
}

const GENERIC_SPARE_NAMES = new Set([
  "offices", "meeting room", "break room", "archive", "stock room", "stores", "storage", "sacristy", "nave", "burgerzaal",
]);

function romanStandingSeats(area: Area, room: PlanRoom): InteriorSeat[] {
  const { w, back, front } = area, cz = (back + front) * 0.5;
  return room.people.map((p, k): InteriorSeat => {
    const sx = Math.max(-w / 2 + 0.4, Math.min(w / 2 - 0.4, (k - (room.people.length - 1) / 2) * 0.72));
    return { p, x: sx, z: cz, at: [sx, 0, cz], aisleX: sx };
  });
}

function romanVenueFallback(area: Area, venue: RomanVenueType, people: readonly Person[], spare: boolean, roomType = ""): { seats: InteriorSeat[]; label: string } {
  switch (venue) {
    case "lupanar": return { seats: romanLupanar(area, people), label: spare ? "Cella" : "Cellae & Corridor" };
    case "pistrinum": return { seats: romanBakery(area, people, false), label: spare ? "Grain & Dough Room" : "Kneading & Mill Court" };
    case "fullonica": return { seats: romanFullonica(area, people, spare), label: spare ? "Cloth Press" : "Fulling Workshop" };
    case "oil-press": return { seats: romanOilPress(area, people), label: spare ? "Oil Store" : "Pressing Room" };
    case "castellum": return { seats: romanCastellum(area, people), label: "Distribution Chamber" };
    case "palaestra": return { seats: romanPalaestra(area, people), label: "Palaestra Portico" };
    case "hospitium":
      return spare
        ? { seats: romanCellBedroom(area, people, false), label: "Guest Cubiculum" }
        : { seats: romanHospitium(area, people), label: "Guest Hall" };
    case "thermopolium":
      return spare
        ? { seats: romanBreakroom(area, people), label: "Back Dining Room" }
        : { seats: romanThermopolium(area, people), label: "Thermopolium Counter" };
    case "horreum": return { seats: romanGuildOrMeasures(area, people, "horreum"), label: "Grain Store" };
    case "taberna": return { seats: romanTaberna(area, people, "shop"), label: spare ? "Cella Penaria" : "Taberna" };
    case "officina": return { seats: romanOfficina(area, people, "craft"), label: spare ? "Craft Store" : "Officina" };
    case "bath-service": return { seats: romanBathService(area, people, false), label: "Bath Attendants" };
    case "sacrarium": return { seats: romanSanctuary(area, false, people), label: "Sacrarium" };
    case "postscaenium": return { seats: romanSpectacleRoom(area, people, "postscaenium"), label: "Postscaenium" };
    case "spoliarium": return { seats: romanSpectacleRoom(area, people, "spoliarium"), label: "Spoliarium" };
    case "watch-post": return { seats: romanGateOrWatch(area, people, false), label: "Custodes Chamber" };
    case "guild-hall": return { seats: romanGuildOrMeasures(area, people, "guild"), label: "Cloth Inspection Hall" };
    case "mensa-ponderaria": {
      if (!spare) return { seats: romanGuildOrMeasures(area, people, "measures"), label: "Measures Recess" };
      const spareLabel = roomType === "archive"
        ? "Aediles' Archive"
        : roomType === "storage" || roomType === "stockroom"
          ? "Grain & Liquid Measures"
          : "Weights Store";
      return { seats: romanStorage(area, people, "weights"), label: spareLabel };
    }
    case "argentaria": return { seats: romanTaberna(area, people, "banker"), label: "Argentaria Counter" };
    default: return { seats: romanArchive(area, people), label: "Tabularium" };
  }
}

/** Furnishes any non-home room in a classical Roman city with authentic period furnishings (zero modern kits or misplaced desks). */
export function furnishRomanPlanRoom(
  area: Area,
  place: InteriorPlace,
  room: PlanRoom,
  grid: RomanDeskGrid,
): PlanFurnished {
  const type = room.type ?? "";
  const name = room.name ?? "";
  const key = name.toLowerCase();
  const venue = romanVenueType(place.use, place.name ?? place.id);
  const genericSpare = GENERIC_SPARE_NAMES.has(key) || /^office\s+\d+$/i.test(name);
  let label = name;
  const seats: InteriorSeat[] = [];
  if (/rotunda of all gods|treadwheel crane quay|marmorarii carving shed/.test(key)) {
    // Bespoke cutaway landmark fixtures own the floor; assigned attendants stand quietly without desks or pews.
    room.people.forEach((p, i) => {
      const sx = (i - (room.people.length - 1) / 2) * 0.9;
      seats.push({ p, x: sx, z: 0, at: [sx, 0, 0], aisleX: sx, station: name });
    });
    return { label, seats, beds: [] };
  }
  if (type === "custom") {
    return { label, seats: romanStandingSeats(area, room), beds: [] };
  }
  if (type === "works") {
    return { label, seats: romanWorksYard(area, name, room.people), beds: [] };
  }
  if (type === "open-lot" || /\bruins?\b|open\s*enclosure/.test(key)) {
    return { label: key === "ruins" ? "Open Enclosure" : label, seats, beds: [] };
  }
  if (type.startsWith("open-")) {
    seats.push(...romanOpenStation(area, type, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "watch-tower") {
    seats.push(...romanGateOrWatch(area, room.people, true));
    return { label, seats, beds: [] };
  }
  if (type === "watch-post" || /gate\s*passage|rampart|bastion|watch|custod|vigil|guard|toll/.test(key)) {
    seats.push(...romanGateOrWatch(area, room.people, false));
    return { label, seats, beds: [] };
  }
  if (type === "lupanar" || type === "lupanar-cell") {
    seats.push(...romanLupanar(area, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "castellum" || /aqueduct|sluice|castellum/.test(key)) {
    seats.push(...romanCastellum(area, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "bath-service" || /bath\s*attendant|balneator/.test(key)) {
    seats.push(...romanBathService(area, room.people, false));
    return { label, seats, beds: [] };
  }
  if (/apodyterium/.test(key)) {
    seats.push(...romanBathService(area, room.people, true));
    return { label, seats, beds: [] };
  }
  if (type === "bath" || /caldarium|tepidarium|frigidarium|natatio|balneum|laconicum/.test(key)) {
    seats.push(...romanBathRoom(area, name, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "palaestra" || /palaestra|exercise|training/.test(key)) {
    seats.push(...romanPalaestra(area, room.people));
    return { label, seats, beds: [] };
  }
  if (
    type === "nave" || type === "cella" || type === "sacrarium" || type === "chapel"
    || (type !== "storage" && /\bcella\b(?!\s*penaria)|sanctuary|temple|pronaos|shrine|lararium|purgatorium|sacrarium|niche/.test(key))
    || (type === "storage" && /\bsacrarium\b/.test(key))
  ) {
    const isCella = type === "nave" || type === "cella" || /\bcella\b(?!\s*penaria)|sanctuary|temple/.test(key);
    seats.push(...romanSanctuary(area, isCella, room.people));
    if (key === "nave") label = "Cella";
    else if (key === "chapel") label = "Shrine";
    return { label, seats, beds: [] };
  }
  if (type === "pistrinum" || type === "bakery" || ((type === "kitchen" || type === "workshop") && /oven|mill|bakery|pistrin/.test(key))) {
    seats.push(...romanBakery(area, room.people, type === "kitchen" || /oven/.test(key)));
    return { label, seats, beds: [] };
  }
  if (type === "fullonica" || ((type === "workshop" || type === "shop-floor") && /fulling|rinsing|cloth\s*press|fullon/.test(key))) {
    seats.push(...romanFullonica(area, room.people, type === "shop-floor" || /cloth\s*press/.test(key)));
    return { label, seats, beds: [] };
  }
  if (type === "oil-press") {
    seats.push(...romanOilPress(area, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "thermopolium" || type === "cafe" || ((type === "shop-floor" || type === "storage") && /thermopol|dolia|caupon|popin|tavern/.test(key))) {
    seats.push(...romanThermopolium(area, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "hospitium") {
    seats.push(...romanHospitium(area, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "mensa-ponderaria") {
    seats.push(...romanGuildOrMeasures(area, room.people, "measures"));
    return { label, seats, beds: [] };
  }
  if (type === "guild-hall" || (type === "meeting" && /fullers?\s*court/.test(key))) {
    seats.push(...romanGuildOrMeasures(area, room.people, "guild"));
    return { label, seats, beds: [] };
  }
  if (type === "horreum" || ((type === "meeting" || type === "storage") && /vegetable\s*market|holitorium|\bhorreum\b/.test(key))) {
    seats.push(...romanGuildOrMeasures(area, room.people, "horreum"));
    return { label, seats, beds: [] };
  }
  if (type === "postscaenium" || /backstage|stage\s*master|skene/.test(key)) {
    seats.push(...romanSpectacleRoom(area, room.people, "postscaenium"));
    return { label, seats, beds: [] };
  }
  if (type === "spoliarium" || /spoil|editor|faction/.test(key)) {
    seats.push(...romanSpectacleRoom(area, room.people, "spoliarium"));
    return { label, seats, beds: [] };
  }
  if ((type === "meeting" || type === "reception") && /arena|orchestra|auditorium|cavea|stage/.test(key)) {
    seats.push(...romanSpectacleRoom(area, room.people, "arena"));
    return { label, seats, beds: [] };
  }
  if (type === "meeting" && /exedra|apse/.test(key)) {
    seats.push(...romanSpectacleRoom(area, room.people, "exedra"));
    return { label, seats, beds: [] };
  }
  if (type === "kitchen") {
    seats.push(...romanHearthKitchen(area, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "bedroom") {
    seats.push(...romanCellBedroom(area, room.people, /drying\s*loft/.test(key)));
    return { label, seats, beds: [] };
  }
  if (type === "living") {
    if (/triclinium|banquet|dining/.test(key)) seats.push(...romanBreakroom(area, room.people));
    else if (/atrium|basin/.test(key)) seats.push(...romanBathRoom(area, name, room.people));
    else seats.push(...romanReception(area, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "passage") {
    seats.push(...romanPorticoPassage(area, room.people));
    return { label, seats, beds: [] };
  }
  if (type === "taberna" || type === "shop-floor" || type === "shop" || type === "grocery" || type === "market" || type === "argentaria" || (type === "storage" && /\btaberna\b/.test(key))) {
    const shopKey = `${key} ${(place.name ?? "").toLowerCase()}`;
    if (type === "argentaria" || /argentaria|moneychang/.test(shopKey)) seats.push(...romanTaberna(area, room.people, "banker"));
    else if (/fish|meat|macellum|produce/.test(shopKey)) seats.push(...romanTaberna(area, room.people, "fish-meat"));
    else if (/loaf|bread/.test(shopKey)) seats.push(...romanTaberna(area, room.people, "bread"));
    else if (/wool|cloth/.test(shopKey)) seats.push(...romanGuildOrMeasures(area, room.people, "guild"));
    else seats.push(...romanTaberna(area, room.people, "shop"));
    return { label: key === "shop" ? "Taberna" : label, seats, beds: [] };
  }
  if (type === "officina" || type === "workshop") {
    if (/armory|practice|gladiator/.test(key)) seats.push(...romanOfficina(area, room.people, "armory"));
    else if (/conceria|coriar|tanner|dye|tinctor/.test(key)) seats.push(...romanOfficina(area, room.people, "tannery"));
    else seats.push(...romanOfficina(area, room.people, "craft"));
    return { label, seats, beds: [] };
  }
  if (type === "storage" || type === "store" || type === "stockroom" || type === "clinic" || type === "gym" || type === "cinema" || type === "ops") {
    seats.push(...romanStorage(area, room.people, key));
    if (key === "stock room" || key === "stores" || key === "storage") label = "Cella Penaria";
    else if (key === "sacristy") label = "Aerarium";
    return { label, seats, beds: [] };
  }
  if (venue && !isRomanDeskVenue(venue) && (genericSpare || type === "spare-office" || type === "office" || type === "archive")) {
    const fallback = romanVenueFallback(area, venue, room.people, type === "spare-office" || type === "archive" || genericSpare, type);
    seats.push(...fallback.seats);
    return { label: genericSpare ? fallback.label : label, seats, beds: [] };
  }
  if (type === "breakroom") {
    if (venue === "hospitium") seats.push(...romanHospitium(area, room.people));
    else seats.push(...romanBreakroom(area, room.people));
    return { label: key === "break room" ? "Triclinium" : label, seats, beds: [] };
  }
  if (type === "reception" || type === "ticket-hall" || type === "waiting") {
    seats.push(...romanReception(area, room.people));
    return { label: key === "reception" ? "Vestibulum" : label, seats, beds: [] };
  }
  if (type === "archive" || /archive|bibliotheca|rolls|tablets/.test(key)) {
    seats.push(...romanArchive(area, room.people));
    return { label: key === "archive" ? "Tabularium" : label, seats, beds: [] };
  }
  if (type === "council" || type === "tribunal" || type === "meeting") {
    romanTribunal(area);
    if (room.people.length && (!venue || isRomanDeskVenue(venue))) seats.push(...romanDesks(area, place, room, grid));
    if (key === "meeting room") label = "Council Hall";
    else if (key === "burgerzaal") label = "Curia Chamber";
    return { label, seats, beds: [] };
  }
  if (type === "spare-office" && !room.people.length) {
    romanArchive(area, []);
    return { label: key === "offices" ? "Tabularium" : label, seats, beds: [] };
  }
  if (venue && !isRomanDeskVenue(venue)) {
    const fallback = romanVenueFallback(area, venue, room.people, false, type);
    seats.push(...fallback.seats);
    return { label: genericSpare ? fallback.label : label, seats, beds: [] };
  }
  seats.push(...romanDesks(area, place, room, grid));
  return { label: /^office\s+\d+$/i.test(name) ? "Tabularium" : label, seats, beds: [] };
}

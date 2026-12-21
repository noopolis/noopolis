// The homes of a real city's map as they were built: the city's typologies (city.json) say which program lays a
// building out, by its year, its shape, its use and its district, the first that holds winning; the program lays it
// out room by room in the order the footprint grid takes them from the street door (footprint-cells.ts):
// - narrow-house (Amsterdam's canal house, grachtenpand): a hall along one party wall with the steep stairs at its
//   end, the front room on the street and the back room on the garden en suite behind sliding doors, a WC off the
//   hall, bedrooms above with a shower room, the attic under the roof with its hoist hatch. A tall one may cook in the
//   souterrain and dine in the back room instead.
// - flats (Amsterdam's portiek and Amsterdam School flats): one flat a floor off the common stair, front room, WC off
//   the corridor, back bedroom and a small kitchen, front and back rooms en suite in about half of them, a shower
//   room as well where the typology says so.
// Variants come from the building (its storeys and cells) and its map index, never from chance. A home that holds
// fewer than two rooms a floor, or that no typology takes, keeps the plain flats (city-map-rooms.ts).
import { CITY_UNIT, insideRing, type CityTypology } from "@noopolis/model";
import { orientedBox, ringArea } from "../../../shared/layout/index.ts";
import type { FootprintGrid, FootprintInput } from "../../../shared/layout/index.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { patioHome } from "./buenos-aires-homes.ts";
import type { City } from "./city-registry.ts";
import type { StreetRoom } from "./street-scene.ts";

export interface HomePlan {
  // The typology's id: the skin dresses its interior by it.
  type: string;
  rows?: 1;
  fixtures?: FootprintInput<StreetRoom>["fixtures"];
  // The rooms each floor must have, in the order they take cells; `spare` fills the cells they leave.
  floors: StreetRoom[][];
  spare(floor: number, slot: number): StreetRoom;
  storeys?: number;
  // The floor the household lives on, when a flat up the stair holds it.
  storey?: number;
  what: string;
}

// Map years before 1200 are the register's stand-ins for an unknown year.
const known = (year: number): number => year >= 1200 ? year : 0;

// Whether a typology's conditions all hold for a building.
function holds(city: City, { when }: CityTypology, b: MapBuilding): boolean {
  const year = known(b.year);
  if (when.yearUnknown !== undefined && when.yearUnknown !== !year) return false;
  if (when.builtFrom !== undefined && !(year && year >= when.builtFrom)) return false;
  if (when.builtBefore !== undefined && !(year && year < when.builtBefore)) return false;
  if (when.uses && !when.uses.includes(b.use)) return false;
  if (when.hasCourtyard !== undefined && when.hasCourtyard !== (b.rings.length > 1)) return false;
  if (when.minHeight !== undefined && !((b.top - b.base) * CITY_UNIT >= when.minHeight)) return false;
  if (when.maxHeight !== undefined && !((b.top - b.base) * CITY_UNIT <= when.maxHeight)) return false;
  if (when.districts && !city.areas.some((area) => when.districts!.includes(area.id) && insideRing(b.centre, area.ring))) return false;
  if (when.minArea !== undefined || when.maxArea !== undefined) {
    const areaSqm = ringArea(b.rings[0] ?? []) * CITY_UNIT * CITY_UNIT;
    if (when.minArea !== undefined && !(areaSqm >= when.minArea)) return false;
    if (when.maxArea !== undefined && !(areaSqm <= when.maxArea)) return false;
  }
  if (when.minWidth !== undefined || when.maxWidth !== undefined || when.minDepthRatio !== undefined || when.maxDepthRatio !== undefined) {
    const { lo, hi } = orientedBox(b.rings[0] ?? []), long = Math.max(hi[0] - lo[0], hi[1] - lo[1]), short = Math.min(hi[0] - lo[0], hi[1] - lo[1]);
    if (when.minWidth !== undefined && !(short >= when.minWidth / CITY_UNIT)) return false;
    if (when.maxWidth !== undefined && !(short <= when.maxWidth / CITY_UNIT)) return false;
    if (when.minDepthRatio !== undefined && !(long >= short * when.minDepthRatio)) return false;
    if (when.maxDepthRatio !== undefined && !(long <= short * when.maxDepthRatio)) return false;
  }
  return true;
}

/** The typology a map building's conditions select, whatever its size. */
export const typologyOf = (city: City, b: MapBuilding): CityTypology | undefined =>
  city.definition.typologies.find((typology) => holds(city, typology, b));

/** The typology a map building's home is laid out as, or undefined for one no typology takes or too small for rooms of its own. */
export function homeTypology(city: City, b: MapBuilding, grid: FootprintGrid): CityTypology | undefined {
  const typology = typologyOf(city, b);
  if (!typology) return undefined;
  if (typology.program === "courtyard-house" || (grid.cells >= 2 && ["casa-chorizo", "conventillo", "propiedad-horizontal"].includes(typology.id))) return typology;
  return grid.cells >= 2 && grid.storeys >= 2 ? typology : undefined;
}

const dressed = (base: StreetRoom, extra: Partial<StreetRoom>): StreetRoom => ({ ...base, ...extra });
const wc = (): StreetRoom => dressed(room("wc", "WC"), { closet: true });
const showerRoom = (): StreetRoom => dressed(room("bath", "Shower room"), { closet: true });
const isBedroom = (r: StreetRoom): boolean => r.type === "bedroom" && r.people.length > 0;

/** The floors of a home on the map: its type's rooms, with the household's own bedrooms (rooms with people) where a
 * home of its type keeps them, from the storey it lives on up. Undefined where the building keeps the plain flats. */
export function homePlan(city: City, b: MapBuilding, grid: FootprintGrid, household: readonly StreetRoom[] = [], storey = 0): HomePlan | undefined {
  const plan = typologyPlan(city, b, grid, household);
  return plan && storey > 0 ? raised(plan, storey) : plan;
}

// A household up the stair: its floors (the first, and those above holding its bedrooms) move up to its storey and the
// neighbours' flats fill the floors below, as far as the building stands.
function raised(plan: HomePlan, storey: number): HomePlan {
  const floors = plan.floors;
  let own = 1;
  while (own < floors.length && floors[own]!.some(isBedroom)) own++;
  const at = Math.min(storey, floors.length - own);
  if (at <= 0) return plan;
  return { ...plan, storey: at, floors: [...floors.slice(own, own + at), ...floors.slice(0, own), ...floors.slice(own + at)] };
}

function typologyPlan(city: City, b: MapBuilding, grid: FootprintGrid, household: readonly StreetRoom[]): HomePlan | undefined {
  const typology = homeTypology(city, b, grid);
  if (!typology) return undefined;
  const bedrooms = household.filter(isBedroom);
  const local = patioHome(typology, grid, bedrooms, b.index);
  if (local) return local;
  if (typology.id === "gruenderzeit-altbau") return altbauFlats(typology, grid, b.index, bedrooms);
  if (typology.id === "plattenbau-wbs70") return plattenbauFlats(typology, grid, b.index, bedrooms);
  if (typology.id === "postwar-infill") return infillFlats(typology, grid, bedrooms);
  if (typology.program === "narrow-house") return narrowHouse(typology, grid, b.index, bedrooms);
  if (typology.program === "palazzo") return palazzoHome(typology, grid, b.index, bedrooms);
  if (typology.program === "tower-house") return towerHouse(typology, grid, b.index, bedrooms);
  if (typology.program === "row-house") return rowHouse(typology, grid, b.index, bedrooms);
  if (typology.program === "palazzina") return palazzinaFlats(typology, grid, b.index, bedrooms);
  if (typology.program === "atrium-domus") return domusHome(typology, grid, bedrooms);
  if (typology.program === "insula") return insulaHome(typology, grid, bedrooms);
  if (typology.program === "courtyard-house") return courtyardHouse(typology, grid, bedrooms);
  return flats(typology, grid, b.index, bedrooms);
}

// Berlin Gruenderzeit Altbau (1850-1930): Vorderhaus Salon en suite with the signature Berliner Zimmer hinge room,
// bedrooms facing street or Hinterhof, side-wing kitchen and bath, and a pitched Dachboden attic on tall blocks.
function altbauFlats(typology: CityTypology, { storeys, cells }: FootprintGrid, seed: number, bedrooms: readonly StreetRoom[]): HomePlan {
  const hinge = cells >= 5 && storeys >= 2;
  const flat = (own: readonly StreetRoom[]): StreetRoom[] => {
    const salon = dressed(room("living", "Salon"), { set: seed % 4 === 0 ? "front-piano" : "front" });
    const berliner = hinge ? [dressed(room("living", "Berliner Zimmer"), { set: "dining", suite: true })] : [];
    const beds = own.length ? own : cells >= 3 ? [room("bedroom", "Schlafzimmer")] : [];
    return [salon, ...berliner, dressed(room("wc", "WC"), { closet: true }), ...beds,
      ...cells >= 4 ? [dressed(room("bath", "Bad"), { closet: true })] : [],
      dressed(room("kitchen", "Küche"), { set: "diner" })];
  };
  const rest = [...bedrooms], floors: StreetRoom[][] = [flat(rest.splice(0, Math.max(1, cells - (hinge ? 3 : 2))))];
  while (rest.length && floors.length < storeys) floors.push([...rest.splice(0, cells), dressed(room("bath", "Bad"), { closet: true })]);
  while (floors.length < storeys) {
    const top = storeys >= 4 && floors.length === storeys - 1;
    floors.push(top ? [dressed(room("attic", "Dachboden"), { set: seed % 3 === 0 ? "attic-studio" : "attic" })] : flat([]));
  }
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A Gründerzeit Altbau with Salon, Berliner Zimmer and Hinterhof",
    spare: (_floor, slot) => slot % 2 ? dressed(room("living", "Arbeitszimmer"), { set: "study" }) : room("bedroom", "Schlafzimmer"),
  };
}

// Berlin GDR Plattenbau WBS 70 (1960-1990): compact Diele, Wohnzimmer onto the loggia, prefabricated internal
// Sanitaerzelle bath/WC, compact galley kitchen and Eltern-/Kinderzimmer on the 6 m structural grid.
function plattenbauFlats(typology: CityTypology, { storeys, cells }: FootprintGrid, seed: number, bedrooms: readonly StreetRoom[]): HomePlan {
  const flat = (own: readonly StreetRoom[]): StreetRoom[] => {
    const beds = own.length ? own : cells >= 3 ? [room("bedroom", seed % 2 ? "Kinderzimmer" : "Schlafzimmer")] : [];
    return [dressed(room("living", "Wohnzimmer"), { set: "front" }), dressed(room("bath", "Sanitärzelle"), { closet: true }),
      ...beds, dressed(room("kitchen", "Küche"), { set: "galley" })];
  };
  const rest = [...bedrooms], floors: StreetRoom[][] = [flat(rest.splice(0, Math.max(1, cells - 2)))];
  while (rest.length && floors.length < storeys) floors.push([...rest.splice(0, cells), dressed(room("bath", "Sanitärzelle"), { closet: true })]);
  while (floors.length < storeys) floors.push(flat([]));
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A WBS 70 Plattenbau flat with compact hall, loggia living room and wet cell",
    spare: (_floor, slot) => slot % 2 ? room("bedroom", "Kinderzimmer") : room("storage", "Abstellkammer"),
  };
}

// Berlin postwar / Kritische Rekonstruktion infill: bright open living room, integrated Wohnkueche, bath and bedrooms.
function infillFlats(typology: CityTypology, { storeys, cells }: FootprintGrid, bedrooms: readonly StreetRoom[]): HomePlan {
  const flat = (own: readonly StreetRoom[]): StreetRoom[] => {
    const beds = own.length ? own : cells >= 3 ? [room("bedroom", "Schlafzimmer")] : [];
    return [dressed(room("living", "Wohnzimmer"), { set: "front" }), dressed(room("wc", "WC"), { closet: true }), ...beds,
      ...cells >= 3 ? [dressed(room("bath", "Bad"), { closet: true })] : [], dressed(room("kitchen", "Wohnküche"), { set: "diner" })];
  };
  const rest = [...bedrooms], floors: StreetRoom[][] = [flat(rest.splice(0, Math.max(1, cells - 2)))];
  while (rest.length && floors.length < storeys) floors.push([...rest.splice(0, cells), dressed(room("bath", "Bad"), { closet: true })]);
  while (floors.length < storeys) floors.push(flat([]));
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A Mitte infill flat with open living-dining room and tiled bath",
    spare: (_floor, slot) => slot % 2 ? dressed(room("living", "Arbeitszimmer"), { set: "study" }) : room("bedroom", "Gästezimmer"),
  };
}

function narrowHouse(typology: CityTypology, { storeys, cells }: FootprintGrid, seed: number, bedrooms: readonly StreetRoom[]): HomePlan {
  const souterrain = storeys >= 4 && seed % 3 === 0, attic = storeys >= 3;
  const floors: StreetRoom[][] = [];
  if (souterrain) floors.push([dressed(room("living", "Souterrain"), { set: "study" }), dressed(room("kitchen", "Kitchen"), { set: "souterrain" })]);
  // The bel-etage: front room on the street, back room on the garden behind the sliding doors, the WC off the hall.
  floors.push([dressed(room("living", "Front room"), { set: seed % 5 === 1 ? "front-piano" : "front" }), wc(),
    souterrain ? dressed(room("living", "Back room"), { set: "dining", suite: true }) : dressed(room("kitchen", "Back room"), { set: "diner", suite: true })]);
  const upper = Math.max(1, storeys - floors.length - (attic ? 1 : 0)), rest = [...bedrooms];
  for (let f = 0; f < upper; f++) {
    const own = rest.splice(0, cells);
    const rooms = own.length ? own : [room("bedroom", f ? "Bedroom" : "Main bedroom")];
    // The shower room off the first bedroom floor's hall.
    if (!f) rooms.splice(1, 0, showerRoom());
    floors.push(rooms);
  }
  const bel = souterrain ? 1 : 0, top = floors.length;
  if (attic) floors.push([dressed(room("attic", "Attic"), { set: seed % 4 === 2 ? "attic-studio" : "attic" }), ...rest.splice(0, Math.max(0, cells - 1))]);
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A narrow house: front and back rooms en suite, bedrooms above and the attic under the roof",
    spare(floor, slot) {
      if (floor === bel) return slot % 3 === 1 ? room("storage", "Pantry") : dressed(room("living", slot ? "Study" : "Garden room"), { set: "study" });
      if (floor < bel) return room("storage", "Store");
      if (attic && floor >= top) return dressed(room("attic", "Attic"), { set: slot % 2 ? "attic-studio" : "attic" });
      return slot % 2 ? dressed(room("living", "Study"), { set: "study" }) : room("bedroom", "Bedroom");
    },
  };
}

function flats(typology: CityTypology, { storeys, cells }: FootprintGrid, seed: number, bedrooms: readonly StreetRoom[]): HomePlan {
  const shower = !!typology.shower, suite = seed % 2 === 0;
  // One flat a floor: the front room on the street, the WC off the corridor, the back bedroom (en suite with the front
  // room in some) and the kitchen at the back by the balcony; an Amsterdam School flat has its shower room too.
  const flat = (own: readonly StreetRoom[]): StreetRoom[] => {
    const back = (own.length ? own : cells >= 3 ? [room("bedroom", "Bedroom")] : []).map((r, i) => i ? r : dressed(r, { suite }));
    return [room("living", "Front room"), wc(), ...back, ...shower && cells >= 3 ? [showerRoom()] : [], dressed(room("kitchen", "Kitchen"), { set: "galley" })];
  };
  const rest = [...bedrooms], floors: StreetRoom[][] = [flat(rest.splice(0, Math.max(1, cells - 2)))];
  // A household with more bedrooms than its flat holds lives in the flat above as well.
  while (rest.length && floors.length < storeys) floors.push([...rest.splice(0, cells), showerRoom()]);
  while (floors.length < storeys) floors.push(flat([]));
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "Flats, one a floor off the common stair",
    spare: (_floor, slot) => slot % 2 ? dressed(room("living", "Box room"), { set: "study" }) : room("bedroom", "Small bedroom"),
  };
}

// Florentine Renaissance palazzo: ground androne, botteghe and store; piano nobile salone, anticamera, studiolo and
// bedchamber; upper family bedrooms, high kitchen and soffitta attic.
function palazzoHome(typology: CityTypology, { storeys, cells }: FootprintGrid, seed: number, bedrooms: readonly StreetRoom[]): HomePlan {
  const rest = [...bedrooms], floors: StreetRoom[][] = [];
  floors.push([dressed(room("living", "Androne"), { set: "front" }), room("storage", "Bottega"), room("storage", "Vaulted store")]);
  const nobileOwn = rest.splice(0, Math.max(1, cells - 3));
  floors.push([dressed(room("living", "Salone"), { set: seed % 3 === 0 ? "front-piano" : "front" }),
    dressed(room("living", "Studiolo"), { set: "study" }), wc(), ...nobileOwn,
    ...(nobileOwn.length ? [] : [room("bedroom", "Camera principale")])]);
  for (let f = 2; f < storeys; f++) {
    const own = rest.splice(0, Math.max(1, cells - 2));
    const list = own.length ? own : [room("bedroom", "Camera da letto")];
    if (f === 2) list.push(dressed(room("kitchen", "Cucina"), { set: "diner" }), showerRoom());
    else if (f === storeys - 1 && storeys >= 4) list.unshift(dressed(room("attic", "Soffitta"), { set: "attic" }));
    else list.push(wc());
    floors.push(list);
  }
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A Renaissance palazzo: vaulted androne, piano nobile salone and upper chambers",
    spare(floor, slot) {
      if (floor === 0) return slot % 2 ? room("storage", "Fondaco") : dressed(room("living", "Porter's lodge"), { set: "study" });
      if (floor === 1) return slot % 2 ? dressed(room("living", "Anticamera"), { set: "dining" }) : room("bedroom", "Camera");
      return slot % 2 ? room("bedroom", "Camera da letto") : dressed(room("living", "Salottino"), { set: "study" });
    },
  };
}

// Florentine medieval casa-torre: vaulted ground bottega, compact living/kitchen on floor 1, stacked bedrooms with
// compact shower room above, top loggetta or attic studio.
function towerHouse(typology: CityTypology, { storeys, cells }: FootprintGrid, seed: number, bedrooms: readonly StreetRoom[]): HomePlan {
  const rest = [...bedrooms], floors: StreetRoom[][] = [];
  floors.push([room("storage", "Bottega"), room("storage", "Fondaco")]);
  floors.push([dressed(room("living", "Sala"), { set: "front" }), dressed(room("kitchen", "Cucina"), { set: "galley" }), wc()]);
  for (let f = 2; f < storeys; f++) {
    if (f === storeys - 1 && storeys >= 4) {
      floors.push([dressed(room("attic", "Loggetta"), { set: seed % 2 ? "attic-studio" : "attic" }), ...rest.splice(0, Math.max(0, cells - 1))]);
      continue;
    }
    const own = rest.splice(0, Math.max(1, cells - 1));
    floors.push([...(own.length ? own : [room("bedroom", "Camera")]), ...(f === 2 ? [showerRoom()] : [wc()])]);
  }
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A medieval casa-torre: vaulted bottega below, stacked hearth and chambers above",
    spare: (floor, slot) => floor === 0 ? room("storage", "Vault") : slot % 2 ? dressed(room("living", "Study"), { set: "study" }) : room("bedroom", "Camera"),
  };
}

// Florentine vernacular casa a schiera: ground bottega and narrow androne, upper floor soggiorno on the street with
// central bath and rear kitchen/bedrooms facing the quiet inner garden, top mansarda under terracotta eaves.
function rowHouse(typology: CityTypology, { storeys, cells }: FootprintGrid, seed: number, bedrooms: readonly StreetRoom[]): HomePlan {
  const rest = [...bedrooms], attic = storeys >= 4, floors: StreetRoom[][] = [];
  floors.push([room("storage", "Bottega"), dressed(room("living", "Androne"), { set: "study" }), room("storage", "Retrobottega")]);
  const livingFloors = Math.max(1, storeys - 1 - (attic ? 1 : 0));
  for (let f = 0; f < livingFloors; f++) {
    const own = rest.splice(0, Math.max(1, cells - 2));
    floors.push([dressed(room("living", "Soggiorno"), { set: f === 0 && seed % 4 === 0 ? "front-piano" : "front" }),
      f === 0 ? showerRoom() : wc(), dressed(room("kitchen", "Cucina"), { set: "diner", suite: seed % 2 === 0 }),
      ...(own.length ? own : [room("bedroom", "Camera")])]);
  }
  if (attic) floors.push([dressed(room("attic", "Mansarda"), { set: seed % 3 === 1 ? "attic-studio" : "attic" }), ...rest.splice(0, Math.max(0, cells - 1))]);
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A Florentine casa a schiera: ground bottega, street soggiorno and courtyard kitchen",
    spare: (floor, slot) => floor === 0 ? room("storage", "Cantina") : slot % 2 ? room("bedroom", "Camera") : dressed(room("living", "Studio"), { set: "study" }),
  };
}

// 19th-century Umbertine / Poggi palazzina along the Viali and Piazza della Repubblica: regular flats off a central stair.
function palazzinaFlats(typology: CityTypology, { storeys, cells }: FootprintGrid, seed: number, bedrooms: readonly StreetRoom[]): HomePlan {
  const suite = seed % 2 === 0, rest = [...bedrooms];
  const flat = (own: readonly StreetRoom[]): StreetRoom[] => {
    const back = (own.length ? own : cells >= 3 ? [room("bedroom", "Camera")] : []).map((r, i) => i ? r : dressed(r, { suite }));
    return [room("living", "Salotto"), wc(), ...back, ...(cells >= 3 ? [showerRoom()] : []), dressed(room("kitchen", "Cucina"), { set: "galley" })];
  };
  const floors: StreetRoom[][] = [flat(rest.splice(0, Math.max(1, cells - 2)))];
  while (rest.length && floors.length < storeys) floors.push([...rest.splice(0, cells), showerRoom()]);
  while (floors.length < storeys) floors.push(flat([]));
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A 19th-century Umbertine palazzina: regular apartments off a pietra serena stair",
    spare: (_floor, slot) => slot % 2 ? dressed(room("living", "Studio"), { set: "study" }) : room("bedroom", "Camera"),
  };
}

// Classical Roman courtyard domus (Vitruvius VI): atrium with impluvium, tablinum reception study,
// triclinium dining hall and culina around the open peristyle garden, with cubicula and balneum above.
function domusHome(typology: CityTypology, { storeys, cells }: FootprintGrid, bedrooms: readonly StreetRoom[]): HomePlan {
  const rest = [...bedrooms], cap = Math.max(2, cells), floors: StreetRoom[][] = [];
  const domusStoreys = Math.min(2, Math.max(1, storeys));
  const ground: StreetRoom[] = [
    dressed(room("living", "Atrium"), { set: "front" }),
    dressed(room("living", "Tablinum"), { set: "study" }),
    dressed(room("living", "Triclinium"), { set: "dining" }),
  ];
  if (cap >= 4) ground.push(dressed(room("kitchen", "Culina"), { set: "diner" }));
  if (cap >= 5) ground.push(dressed(room("living", "Peristylium"), { set: "study" }));
  if (domusStoreys === 1) {
    ground.push(...rest.splice(0, rest.length));
  }
  floors.push(ground);
  if (domusStoreys >= 2) {
    const upper: StreetRoom[] = [...(rest.length ? rest.splice(0, rest.length) : [room("bedroom", "Cubiculum")])];
    if (upper.length < cap) upper.push(room("bath", "Balneum"));
    floors.push(upper);
  }
  return {
    type: typology.id, floors, storeys: domusStoreys, what: typology.what ?? "A classical domus: atrium, tablinum, triclinium, peristyle garden and cubicula",
    spare: (floor, slot) => floor === 0
      ? (slot % 2 ? dressed(room("living", "Peristylium"), { set: "study" }) : room("storage", "Cella penaria"))
      : (slot % 2 ? room("bedroom", "Cubiculum") : dressed(room("living", "Exedra"), { set: "study" })),
  };
}

// Classical Roman multi-storey brick insula: ground-floor tabernae shops fronting the street, stacked cenacula
// apartments above off the interior timber/masonry stairwell.
function insulaHome(typology: CityTypology, { storeys, cells }: FootprintGrid, bedrooms: readonly StreetRoom[]): HomePlan {
  const rest = [...bedrooms], cap = Math.max(2, cells), floors: StreetRoom[][] = [];
  const ground: StreetRoom[] = [room("storage", "Taberna"), room("storage", "Thermopolium")];
  if (cap >= 3) ground.push(room("living", "Vestibulum"));
  floors.push(ground);
  const cenaculum = (floor: number, own: readonly StreetRoom[]): StreetRoom[] => {
    const livingName = floor === 1 ? "Triclinium" : "Cenaculum";
    const rooms: StreetRoom[] = [dressed(room("living", livingName), { set: floor === 1 ? "dining" : "front" })];
    if (cap >= 3) rooms.push(dressed(room("kitchen", "Focus"), { set: "galley" }));
    const renamed = own.map((r) => (r.name === "Bedroom" ? { ...r, name: "Cubiculum" } : r));
    rooms.push(...(renamed.length ? renamed : [room("bedroom", "Cubiculum")]));
    return rooms;
  };
  for (let f = 1; f < storeys; f++) floors.push(cenaculum(f, rest.splice(0, Math.max(1, cap - (cap >= 3 ? 2 : 1)))));
  if (rest.length) floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A multi-storey brick insula: ground tabernae with stacked cenacula apartments above",
    spare: (floor, slot) => floor === 0
      ? (slot % 2 ? room("storage", "Taberna") : room("storage", "Horreum"))
      : (slot % 2 ? room("bedroom", "Cubiculum") : dressed(room("living", "Cenaculum"), { set: "front" })),
  };
}

// Classical Mediterranean courtyard house: ground prothyron entry around an open inner courtyard (aule),
// men's dining hall (andron), hearth kitchen and store; upper women's and family quarters (gynaikeion, thalamos).
function courtyardHouse(typology: CityTypology, { storeys, cells }: FootprintGrid, bedrooms: readonly StreetRoom[]): HomePlan {
  const rest = [...bedrooms], cap = Math.max(2, cells), floors: StreetRoom[][] = [];
  const ground: StreetRoom[] = [
    dressed(room("living", "Andron (Dining Hall)"), { set: "dining" }),
    dressed(room("kitchen", "Aule & Oikos Hearth"), { set: "diner" }),
  ];
  if (cap >= 3) ground.push(dressed(room("living", "Pastas Portico"), { set: "front" }));
  if (cap >= 4) ground.push(room("storage", "Tamieion (Store)"));
  if (storeys <= 1) ground.push(...rest.splice(0, Math.max(0, cap - ground.length)));
  floors.push(ground);
  for (let f = 1; f < storeys; f++) {
    const own = rest.splice(0, Math.max(1, cap - 1));
    floors.push([
      dressed(room("living", "Gynaikeion"), { set: "study" }),
      ...(own.length ? own : [room("bedroom", "Thalamos")]),
    ]);
  }
  if (rest.length) floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A courtyard house around an open inner aule with andron, hearth and upper chambers",
    spare: (floor, slot) => floor === 0
      ? (slot % 2 ? dressed(room("living", "Pastas Portico"), { set: "study" }) : room("storage", "Tamieion (Store)"))
      : (slot % 2 ? room("bedroom", "Thalamos") : dressed(room("living", "Loom Room"), { set: "study" })),
  };
}

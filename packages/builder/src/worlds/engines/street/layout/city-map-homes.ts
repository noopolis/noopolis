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
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FootprintGrid } from "../../../shared/layout/footprint-plan.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import type { City } from "./city-registry.ts";
import type { StreetRoom } from "./street-scene.ts";

export interface HomePlan {
  // The typology's id: the skin dresses its interior by it.
  type: string;
  // The rooms each floor must have, in the order they take cells; `spare` fills the cells they leave.
  floors: StreetRoom[][];
  spare(floor: number, slot: number): StreetRoom;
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
  if (when.districts && !city.areas.some((area) => when.districts!.includes(area.id) && insideRing(b.centre, area.ring))) return false;
  if (when.maxWidth !== undefined || when.minDepthRatio !== undefined) {
    const { lo, hi } = orientedBox(b.rings[0] ?? []), long = Math.max(hi[0] - lo[0], hi[1] - lo[1]), short = Math.min(hi[0] - lo[0], hi[1] - lo[1]);
    if (when.maxWidth !== undefined && !(short <= when.maxWidth / CITY_UNIT)) return false;
    if (when.minDepthRatio !== undefined && !(long >= short * when.minDepthRatio)) return false;
  }
  return true;
}

/** The typology a map building's conditions select, whatever its size. */
export const typologyOf = (city: City, b: MapBuilding): CityTypology | undefined =>
  city.definition.typologies.find((typology) => holds(city, typology, b));

/** The typology a map building's home is laid out as, or undefined for one no typology takes or too small for rooms of its own. */
export function homeTypology(city: City, b: MapBuilding, grid: FootprintGrid): CityTypology | undefined {
  return grid.cells < 2 || grid.storeys < 2 ? undefined : typologyOf(city, b);
}

const dressed = (base: StreetRoom, extra: Partial<StreetRoom>): StreetRoom => ({ ...base, ...extra });
const wc = (): StreetRoom => dressed(room("wc", "WC"), { closet: true });
const showerRoom = (): StreetRoom => dressed(room("bath", "Shower room"), { closet: true });
const isBedroom = (r: StreetRoom): boolean => r.type === "bedroom" && r.people.length > 0;

/** The floors of a home on the map: its type's rooms, with the household's own bedrooms (rooms with people) where a
 * home of its type keeps them. Undefined where the building keeps the plain flats. */
export function homePlan(city: City, b: MapBuilding, grid: FootprintGrid, household: readonly StreetRoom[] = []): HomePlan | undefined {
  const typology = homeTypology(city, b, grid);
  if (!typology) return undefined;
  const bedrooms = household.filter(isBedroom);
  return typology.program === "narrow-house" ? narrowHouse(typology, grid, b.index, bedrooms) : flats(typology, grid, b.index, bedrooms);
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

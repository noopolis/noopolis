import type { CityTypology } from "@noopolis/model";
import { citySolids, inFootprint, type FootprintGrid, type PlaceFrame } from "../../../shared/layout/index.ts";
import { room } from "./city-map-rooms.ts";
import type { StreetRoom } from "./street-scene.ts";

function patio(frame: PlaceFrame) {
  const { hall, hallRun, scale } = frame.layout;
  const centre = (hall[0] + hall[1]) / 2, step = Math.min(scale * .45, (hall[1] - hall[0]) / 3);
  const tiles = citySolids();
  const start = hallRun[0] + (hallRun[1] - hallRun[0]) * .28;
  const end = hallRun[0] + (hallRun[1] - hallRun[0]) * .72;
  for (let along = start, column = 0; along + step < end; along += step, column++) {
    for (let row = -1; row <= 1; row++) {
      const across = centre + row * step;
      if (![along, along + step].every(pos => [across - step / 2, across + step / 2].every(side => inFootprint([pos, side], frame.rings)))) continue;
      tiles.box(along + step / 2, .136, across, step * .98, .005, step * .98, (column + row) % 2 ? "#ac6040" : "#edd2a1");
    }
  }
  return [{ faces: tiles.faces, labels: [{ name: "Patio", at: [(start + end) / 2, .25, centre] as [number, number, number] }] }];
}

const BA_HOUSE_TITLES: Readonly<Record<string, string>> = {
  "casa-chorizo": "Casa chorizo",
  conventillo: "Conventillo",
  "petit-hotel": "Petit hôtel",
  "renta-francesa": "Casa de renta",
  "torre-portena": "Torre porteña",
};

/** Porteño building title for an unnamed Buenos Aires / Almagro house, by typology and height. */
export function buenosAiresHouseTitle(typologyId: string | undefined, area: number, heightM: number): string {
  if (typologyId && BA_HOUSE_TITLES[typologyId]) return BA_HOUSE_TITLES[typologyId]!;
  return heightM <= 7.5 && area < 40 ? "Casa porteña" : "Edificio porteño";
}

function propiedadHorizontal(typology: CityTypology, { storeys, cells }: FootprintGrid, seed: number, bedrooms: readonly StreetRoom[]) {
  const shower = !!typology.shower, suite = seed % 2 === 0;
  const flat = (own: readonly StreetRoom[]): StreetRoom[] => {
    const back = (own.length ? own : cells >= 3 ? [room("bedroom", "Dormitorio")] : []).map((r, i) => i ? r : { ...r, suite });
    return [
      room("living", "Living comedor"),
      { ...room("wc", "Toilette"), closet: true },
      ...back,
      ...(shower && cells >= 3 ? [{ ...room("bath", "Baño"), closet: true }] : []),
      { ...room("kitchen", "Cocina"), set: "galley" },
    ];
  };
  const rest = [...bedrooms], floors: StreetRoom[][] = [flat(rest.splice(0, Math.max(1, cells - 2)))];
  while (rest.length && floors.length < storeys) floors.push([...rest.splice(0, cells), { ...room("bath", "Baño"), closet: true }]);
  while (floors.length < storeys) floors.push(flat([]));
  floors.at(-1)!.push(...rest);
  return {
    type: typology.id, floors, what: typology.what ?? "A propiedad horizontal block of porteño flats",
    spare: (_floor: number, slot: number) => slot % 2 ? { ...room("living", "Escritorio"), set: "study" } : room("bedroom", "Dormitorio"),
  };
}

export function patioHome(typology: CityTypology, grid: FootprintGrid, bedrooms: readonly StreetRoom[], seed = 0) {
  const { id, what } = typology;
  if (id === "propiedad-horizontal") return propiedadHorizontal(typology, grid, seed, bedrooms);
  const shared = id === "conventillo", single = id === "casa-chorizo", mansion = id === "petit-hotel";
  if (!shared && !single && !mansion && id !== "renta-francesa" && id !== "torre-portena") return undefined;
  const beds = [...bedrooms], floors: StreetRoom[][] = [];
  const count = single ? 1 : Math.max(1, grid.storeys);
  const bedroom = () => room("bedroom", shared ? "Pieza" : "Dormitorio");
  for (let level = 0; level < count; level++) {
    const floor: StreetRoom[] = [];
    if (!shared && (!mansion || !level))
      floor.push({ ...room("living", id === "torre-portena" ? "Living comedor" : "Sala"), set: "front" });
    if ((mansion && !level) || (id === "renta-francesa" && grid.cells >= 5))
      floor.push({ ...room("living", "Comedor"), set: "dining", suite: true });
    if (!mansion || level > 0) {
      const own = beds.splice(0, Math.max(1, grid.cells - floor.length - 2));
      floor.push(...(own.length ? own : [bedroom()]));
    }
    if (!mansion || !level) floor.push({ ...room("kitchen", shared ? "Cocina común" : "Cocina"), set: "galley" });
    floor.push({ ...room("bath", shared ? "Baño común" : "Baño"), closet: true });
    floors.push(floor);
  }
  floors.at(-1)!.push(...beds);
  return {
    type: id, floors, storeys: count, what: what ?? id, spare: bedroom,
    ...((single || shared) && { rows: 1 as const, fixtures: patio }),
  };
}

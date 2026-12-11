import type { CityTypology } from "@noopolis/model";
import { citySolids, inFootprint, type FootprintGrid, type PlaceFrame } from "../../../shared/layout/index.ts";
import type { HomePlan } from "./city-map-homes.ts";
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

export function patioHome({ id, what }: CityTypology, grid: FootprintGrid, bedrooms: readonly StreetRoom[]): HomePlan | undefined {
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

// The builders of free-standing monuments a city's streetscape places by a point (city.json `streetscape.monuments`):
// what OpenStreetMap maps as no building, drawn on the street detail tiles. Each draws in metres times `scale`.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { drawNeptunbrunnen } from "./berlin-neptunbrunnen.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { cityMonuments } from "./city-streetscape.ts";

export interface MonumentBuilder {
  /** How high it reaches, in metres. */
  readonly topM: number;
  draw(m: CitySolids, base: readonly [number, number, number], scale: number): void;
}

export const monumentBuilders: Readonly<Record<string, MonumentBuilder>> = {
  "berlin/neptunbrunnen": { topM: 10, draw: (m, base, scale) => drawNeptunbrunnen(m, base, scale) },
};

/** How high, in map units over the ground, the tallest monument a city places reaches. */
export const cityMonumentTop = (cityId: string): number =>
  Math.max(0, ...cityMonuments(cityId).map((m) => monumentBuilders[m.builder]?.topM ?? 0)) / CITY_UNIT;

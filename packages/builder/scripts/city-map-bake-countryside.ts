// Regional ground only. Sources, resolution and reconstruction limits in docs/cities/countryside.md.
import { readFile } from "node:fs/promises";
import { encodeHorizon, encodeRun, type CityHorizonFile } from "../src/worlds/engines/street/layout/city-map-format.ts";

interface Survey {
  bounds: [number, number, number, number];
  cols: number;
  rows: number;
  metres: number[];
  bank: [number, number][];
}

export async function countryside(city: string, datum: number): Promise<CityHorizonFile> {
  const { bounds, cols, rows, metres, bank } = JSON.parse(
    await readFile(new URL(`./${city}-countryside.json`, import.meta.url), "utf8"),
  ) as Survey;
  if (metres.length !== cols * rows || !metres.every(Number.isFinite)) throw Error("Incomplete regional survey");
  // Only the sea contour is classified. Land is shaded continuously from the measured heights.
  const biomes = metres.map(h => h + datum <= 0 ? 1 : 0);
  const river: number[] = [];
  encodeRun(bank, river);
  return { ...encodeHorizon(bounds, cols, rows, metres, biomes), river };
}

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

export async function countryside(city: string, seaDatum?: number): Promise<CityHorizonFile> {
  const { bounds, cols, rows, metres, bank } = JSON.parse(
    await readFile(new URL(`./${city}-countryside.json`, import.meta.url), "utf8"),
  ) as Survey;
  if (metres.length !== cols * rows || !metres.every(Number.isFinite)) throw Error("Incomplete regional survey");
  // Only coastal surveys supply a sea datum. Retain the largest connected body
  // touching the border so isolated low points do not turn into sea.
  const biomes = new Array<number>(metres.length).fill(0);
  if (seaDatum !== undefined) {
    const seen = new Uint8Array(metres.length);
    let sea: number[] = [];
    for (let i = 0; i < metres.length; i++) {
      const col = i % cols;
      if (col && col !== cols - 1 && i >= cols && i < metres.length - cols) continue;
      const body: number[] = [];
      const visit = (j: number) => {
        if (seen[j] || metres[j]! > -seaDatum) return;
        seen[j] = 1;
        body.push(j);
      };
      visit(i);
      for (const j of body) {
        if (j % cols) visit(j - 1);
        if (j % cols !== cols - 1) visit(j + 1);
        if (j >= cols) visit(j - cols);
        if (j < metres.length - cols) visit(j + cols);
      }
      if (body.length > sea.length) sea = body;
    }
    for (const i of sea) {
      metres[i] = -seaDatum;
      biomes[i] = 1;
    }
  }
  const river: number[] = [];
  encodeRun(bank, river);
  return { ...encodeHorizon(bounds, cols, rows, metres, biomes), river };
}

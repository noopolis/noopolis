import { expect, it } from "vitest";
import { thingModel, type ThingModel } from "../layout/index.ts";
import { looseThings } from "./loose-things.ts";

const all: ThingModel[] = ["laptop", "phone", "book", "bag", "packet", "meal", "cup"];

it("stands every thing on its foot where it was left", () => {
  const parts = looseThings(all.map((what, i) => ({ what, at: [i, 2, 3], heading: 0, scale: 1 })));
  expect(new Set(parts.map((part) => part.id)).size).toBe(all.length);
  for (const [i, { mesh, at }] of parts.entries()) {
    const points = mesh.faces.flatMap((face) => face.points), of = (axis: number) => points.map((p) => p[axis]!);
    expect(at[0]).toBe(i);
    expect(Math.min(...of(1)), all[i]!).toBeGreaterThanOrEqual(-.001);
    expect(Math.min(...of(1)), all[i]!).toBeLessThan(.02);
    for (const axis of [0, 2]) expect(Math.abs(Math.min(...of(axis)) + Math.max(...of(axis))) / 2, all[i]!).toBeLessThan(.06);
  }
  expect(looseThings([{ what: "book", at: [0, 0, 0], heading: 0, scale: 1 }])[0]!.mesh).toBe(parts[2]!.mesh);
});

it("knows a thing by its name and leaves out what has no model", () => {
  const names = { laptop: "laptop", "drawing book": "book", "Alma's colored pencils": "packet", "cloth shopping tote": "bag", "plate of polenta": "meal", "cup of tea": "cup" };
  for (const [name, model] of Object.entries(names)) expect(thingModel(name)).toBe(model);
  for (const name of ["roll of tape", "large cardboard box", "cotton mask", "spray bottle of diluted alcohol"]) expect(thingModel(name)).toBeUndefined();
});

// What the page keeps of the riders a day of traffic brings by: sizes after a full garbage collection, no timing.
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";
import { riderBounds } from "./cabin-riders.ts";
import { lookModel, lookWhole } from "./body-look-models.ts";
import { trafficInstances } from "./traffic-models.ts";

setFlagsFromString("--expose-gc");
const collect = runInNewContext("gc") as () => void;
const kept = (): number => { collect(); collect(); const { heapUsed, arrayBuffers } = process.memoryUsage(); return (heapUsed + arrayBuffers) / 1e6; };
const looks = Object.assign(() => "person" as const, {});
const riders = (hour: number, count: number): string[] => Array.from({ length: count }, (_, i) => `rider-${hour}-${i}`);
const cars = (ids: readonly string[]): Parameters<typeof trafficInstances>[0] =>
  ids.map((id, i) => ({ id: "bike-" + id, driver: id, mode: "cycle", at: [i, 0, 0], heading: 0, moving: true }));

test("riders nobody has drawn keep no body of their own", () => {
  const ids = riders(0, 1200);
  for (const id of ids) lookModel("person", id, "seated");
  const before = kept(), drawn = trafficInstances(cars(ids), undefined, undefined, undefined, looks);
  expect(drawn.filter((item) => item.body?.look)).toHaveLength(ids.length);
  expect(kept() - before).toBeLessThan(40);
});

test("a day of riders seen one street at a time keeps the last streets, not the day", () => {
  const before = kept();
  for (let hour = 1; hour <= 24; hour++)
    for (const id of riders(hour, 100)) { const mesh = lookWhole(lookModel("person", id, "seated")!); expect(mesh.packedVertices ?? new Float32Array(mesh.vertices)).not.toHaveLength(0); }
  expect(kept() - before).toBeLessThan(120);
});

test("a merged rider measures and draws as its parts do", () => {
  const model = lookModel("person", "eva", "seated")!, whole = lookWhole(model);
  const ys = whole.vertices.filter((_, i) => i % 6 === 1), xs = whole.vertices.filter((_, i) => i % 6 === 0);
  expect(riderBounds(whole).slice(0, 4)).toEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]);
  expect((whole.packedVertices ?? []).every((v, i) => v === Math.fround(whole.vertices[i]!)) && whole.packedVertices?.length === whole.vertices.length).toBe(true);
  expect(whole.vertexCount).toBe([model.mid, ...model.parts].reduce((n, part) => n + part.vertexCount, 0));
  expect(lookWhole(model)).toBe(whole);
});

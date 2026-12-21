import { test, expect } from "vitest";
import { citySolids, fixtureSheet, FLOOR, MODEL_PER_METRE, furnishVenue, type FixtureName } from "../layout/index.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { registryEntries } from "#registry";
import { registryDocument } from "../../../simulation/catalog/index.ts";
import { liveBodyLooks } from "../../core/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { trafficInstances } from "./traffic-models.ts";
import { ageGroup } from "@noopolis/model";
import type { Person } from "@noopolis/model";

test("the shared café plan keeps fixture heights in metres in every scene", async () => {
  await preloadInteriorKit();
  const m = citySolids();
  furnishVenue({ m, w: 9, x: 0, front: 5, back: -5, door: 0 },
    { type: "cafe", name: "", people: [{ id: "maker", stationary: true } as Person] });
  const fixtures = (name: FixtureName) => m.fixtures.filter(f => f.name === name);
  const height = (name: FixtureName) => fixtures(name).map(f => f.scale[1]! * fixtureSheet(name).size[1]! / MODEL_PER_METRE);
  const ranges = { "cafe-table": [.68, .8], "cafe-chair": [.72, 1], stool: [.7, .85],
    counter: [.88, 1.07], espresso: [.45, .64], grinder: [.4, .58], "pastry-case": [.3, .46], cup: [.06, .12],
    pendant: [.6, 1], menu: [.85, 1.15] } as const;
  for (const name of Object.keys(ranges) as (keyof typeof ranges)[]) {
    expect(height(name).length, name).toBeGreaterThan(0);
    for (const h of height(name)) {
      expect(h, name).toBeGreaterThanOrEqual(ranges[name][0]);
      expect(h, name).toBeLessThanOrEqual(ranges[name][1]);
    }
  }
  const ledge = m.faces.find(({ points }) => points.every(p => Math.abs((p[1]! - FLOOR) / MODEL_PER_METRE - 1.05) < .001)
    && Math.max(...points.map(p => p[0]!)) - Math.min(...points.map(p => p[0]!)) > 4 * MODEL_PER_METRE);
  expect(ledge, "raised customer ledge").toBeDefined();
  expect(height("counter")[0]).toBeCloseTo(.9);
  expect(height("counter").at(-1)).toBeCloseTo(1.05);
  for (const name of ["espresso", "grinder", "pastry-case"] as const)
    expect((fixtures(name)[0]!.at[1]! - FLOOR) / MODEL_PER_METRE).toBeCloseTo(.9);
});

test("every scene's cast stands at plausible height in the shared street frame", async () => {
  await preloadBodyModels(["people-mid", "people-near", "automata", "automata-far"]);
  for (const entry of registryEntries) {
    if (entry.kind !== "society" || !entry.slug.startsWith("scene-")) continue;
    const project = registryDocument("society/" + entry.slug);
    const resolve = liveBodyLooks(project);
    for (const p of project.people) {
      const child = ageGroup(p) === "child";
      const [body] = trafficInstances([{ id: p.id, mode: "walk", child, at: [0, 0, 0] }], "modern", {}, undefined,
        resolve);
      const model = body!.body?.look;
      let top = 0;
      for (const mesh of model?.close ?? [body!.mesh]) for (const face of mesh.faces)
        for (const v of face.points) top = Math.max(top, v[1]!);
      const h = top * body!.scale / MODEL_PER_METRE;
      expect.soft(h, p.id).toBeGreaterThan(child ? .75 : 1.4);
      expect.soft(h, p.id).toBeLessThan(2.1);
      if (p.id === "max-blackwood") expect.soft(h).toBeCloseTo(1.57, 2);
    }
  }
});

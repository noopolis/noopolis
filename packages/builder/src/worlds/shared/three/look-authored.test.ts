import { test, vi } from "vitest";
import assert from "node:assert/strict";
import * as files from "#body-models";
import { preloadBodyModels } from "./body-models.ts";
import { lookModel } from "./body-look-models.ts";
import { authoredPerson } from "./look-authored-person.ts";
import { frameOf, personOf } from "./look-person-traits.ts";

test("fitting a distant sleeper to the bed only uses crowd files", async () => {
  await preloadBodyModels(["far", "birds-far"]);
  const load = vi.spyOn(files, "loadBodyFile");
  try {
    const horse = lookModel("horse", "bay", "sleeping")!;
    const gull = lookModel("gull", "snow", "seated")!;
    assert.ok(horse.mid.faces.length && gull.mid.faces.length);
    assert.deepEqual(load.mock.calls, []);
    assert.ok(horse.near.length && gull.close.length);
    assert.deepEqual(load.mock.calls, [["horse"], ["birds"]]);
    await Promise.all(load.mock.results.map((entry) => entry.value));
  } finally {
    load.mockRestore();
  }
});

test("tailored coats stay slim over standing and seated legs and seat lapels on elder chests", async () => {
  await preloadBodyModels(["people-near"]);
  const p = { ...personOf("coat-check", false), age: "elder" as const, presents: "man" as const, build: "average" as const, physique: "average" as const, garment: "coat" as const };
  const f = frameOf(p.build, p.age, p.presents);
  const standing = authoredPerson(p, f, "standing", p.scale, true, undefined)!;
  const torsoPts = standing.parts[0]!.faces.flatMap((face) => face.points);
  const coatMesh = standing.parts.find((part, i) => i >= 3 && part.faces.some((face) => face.points.some(([, y = 0]) => y > .35 && y < .45)))!;
  const coatPts = coatMesh.faces.flatMap((face) => face.points);
  const hemMaxX = Math.max(...coatPts.filter(([, y = 0]) => y < .52).map(([x = 0]) => Math.abs(x)));
  assert.ok(hemMaxX < .11, `standing coat hem should not bell outward: ${hemMaxX.toFixed(3)}`);
  // Ensure the tailored coat still clears the front-outer and back-outer thighs without poke-through.
  const legPts = standing.parts[2]!.faces.flatMap((face) => face.points).filter(([, y = 0]) => y > .38 && y < .50);
  const cornerLeg = Math.max(...legPts.filter(([, , z = 0]) => Math.abs(z) > .07).map(([x = 0]) => Math.abs(x)));
  const cornerCoat = Math.max(...coatPts.filter(([, y = 0, z = 0]) => y > .38 && y < .50 && Math.abs(z) > .07).map(([x = 0]) => Math.abs(x)));
  assert.ok(cornerCoat > cornerLeg + .012, `coat corner (${cornerCoat.toFixed(3)}) pinches thigh (${cornerLeg.toFixed(3)})`);
  const chestFront = Math.max(...torsoPts.filter(([, y = 0]) => y > .64 && y < .74).map(([x = 0]) => x));
  const lapelFront = Math.max(...coatPts.filter(([, y = 0]) => y > .64 && y < .74).map(([x = 0]) => x));
  assert.ok(lapelFront - chestFront < .014, `elder coat lapel floats too far ahead of chest: ${(lapelFront - chestFront).toFixed(3)}`);

  const seated = authoredPerson(p, f, "seated", p.scale, true, undefined)!;
  const seatedLegs = seated.parts[2]!.faces.flatMap((face) => face.points);
  const seatedCoat = seated.parts.find((part, i) => i >= 3 && part.faces.some((face) => face.points.some(([, y = 0]) => y > .62 && y < .74)))!;
  const thighTop = Math.max(...seatedLegs.filter(([x = 0]) => x > .06).map(([, y = 0]) => y));
  const lapCoatTop = Math.max(...seatedCoat.faces.flatMap((face) => face.points).filter(([x = 0, y = 0]) => x > .08 && y < .52).map(([, y = 0]) => y));
  assert.ok(lapCoatTop - thighTop < .025, `seated coat front arches too far above thighs: ${(lapCoatTop - thighTop).toFixed(3)}`);
});

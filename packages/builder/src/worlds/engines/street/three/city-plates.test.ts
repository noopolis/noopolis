import assert from "node:assert/strict";
import { afterAll, beforeAll, test } from "vitest";
import { renderLook, setRenderLook } from "../../../core/index.ts";
import { loadVehicleFile, materialRgb, vehicleAsset } from "../../../shared/three/index.ts";
import { findCityById } from "../layout/city-registry.ts";

const YELLOW = "#f3cc63", BLUE = "#123896", MODELS = ["hatchback", "sedan", "kei", "van", "taxi", "berlin-police"] as const;
// What a plate shows from its left to its right, by city.
const CITIES: Readonly<Record<string, readonly ["yellow" | "white", left: boolean, right: boolean]>> = {
  amsterdam: ["yellow", false, false], "amsterdam-ndsm": ["yellow", false, false],
  berlin: ["white", true, false], "berlin-zehlendorf": ["white", true, false],
  paris: ["white", true, true], evian: ["white", true, true], florence: ["white", true, true],
  tokyo: ["white", false, false], "new-york": ["white", false, false], doral: ["white", false, false],
  "buenos-aires": ["white", false, false], "buenos-aires-almagro": ["white", false, false],
};
const look = renderLook();
beforeAll(async () => { await Promise.all(MODELS.map((name) => loadVehicleFile(name + "-near"))); });
afterAll(() => { setRenderLook(look); });

const plates = (city: string) => findCityById(city)!.definition.plates;
const body = (name: string, city: string): number[] => vehicleAsset({ name, section: "body", unit: 1 }, true, undefined, plates(city))!.body.vertices;

/** The middles across, seen from the front (1) or the rear (-1) with the left first, of the corners in a colour. */
function corners(vertices: readonly number[], hex: string, front: number): number[] {
  const paint = materialRgb(hex), out: number[] = [];
  for (let i = 0; i < vertices.length; i += 6)
    if (vertices[i]! * front > 1 && vertices[i + 1]! < .7 && paint.every((part, k) => Math.abs(part - vertices[i + 3 + k]!) < 1e-6)) out.push(vertices[i + 2]! * -front);
  return out.sort((a, b) => a - b);
}

for (const [city, [base, left, right]] of Object.entries(CITIES)) test(`${city} has ${base} plates with a blue strip ${left ? right ? "on both ends" : "on the left" : "nowhere"}`, () => {
  setRenderLook("detailed");
  assert.equal(renderLook(), "detailed");
  for (const name of MODELS) for (const front of [1, -1]) {
    const vertices = body(name, city), white = plates(city)?.color, strips = corners(vertices, BLUE, front), where = `${name} ${front}`;
    assert.equal(corners(vertices, white ?? YELLOW, front).length, 4, where);
    if (white) {
      assert.ok(Math.min(...materialRgb(white)) > .8, where);
      assert.equal(corners(vertices, YELLOW, front).length, 0, where);
    }
    assert.equal(base, white ? "white" : "yellow");
    assert.deepEqual([strips.filter((across) => across < -.17).length, strips.filter((across) => across > .17).length], [left ? 4 : 0, right ? 4 : 0], where);
  }
});

test("a city's own plates show no characters", () => {
  setRenderLook("detailed");
  for (const name of MODELS) {
    const { vertices, surfaceData } = vehicleAsset({ name, section: "body", unit: 1 }, true, undefined, plates("paris"))!.body;
    const paints = [plates("paris")!.color, BLUE].map((hex) => materialRgb(hex));
    let seen = 0;
    for (let i = 0; i < vertices.length / 6; i++) {
      if (Math.abs(vertices[i * 6]!) < 1 || vertices[i * 6 + 1]! > .7 || !paints.some((paint) => paint.every((part, k) => Math.abs(part - vertices[i * 6 + 3 + k]!) < 1e-6))) continue;
      seen++;
      // The first of the four by four tiles is the plain one.
      assert.deepEqual([...surfaceData!.slice(i * 4, i * 4 + 2)], [.0625, .125], name);
    }
    assert.equal(seen, 24, name);
  }
});

test("the other looks keep the plates of the models", () => {
  for (const other of ["current", "pixel"] as const) {
    setRenderLook(other);
    for (const name of MODELS) assert.strictEqual(body(name, "berlin"), body(name, "amsterdam"));
  }
});

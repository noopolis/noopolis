import { describe, expect, it } from "vitest";
import { cityCar, cityTaxi, cityVan } from "./city-road-vehicles.ts";
import { cityMesh } from "./city-mesh.ts";
import type { MeshSink } from "./city-mesh.ts";

// The faces lit in their own colour, by colour and the side of the car (local z) they sit on.
function lamps(build: (m: MeshSink) => void): { css: string; z: number }[] {
  const m = cityMesh();
  build(m);
  return m.faces.filter((f) => f.paint.selfLit).map((f) => ({ css: f.paint.css, z: Math.sign(f.points.reduce((s, p) => s + (p[2] ?? 0), 0)) }));
}
const bright = (lit: { css: string }[], hue: (rgb: number[]) => boolean): number =>
  lit.filter(({ css }) => hue(css.match(/\d+/g)!.map(Number))).length;
const red = ([r, g]: number[]): boolean => r! > 200 && g! < 80, amber = ([r, g, b]: number[]): boolean => r! > 200 && g! > 120 && b! < 80;

describe("road vehicle lamps", () => {
  it.each([["car", (m: MeshSink, braking: boolean, signal: number) => cityCar(m, "#c04050", undefined, braking, signal)],
    ["van", (m: MeshSink, braking: boolean, signal: number) => cityVan(m, undefined, braking, signal)],
    ["taxi", (m: MeshSink, braking: boolean, signal: number) => cityTaxi(m, undefined, braking, signal)]])(
    "lights the %s's brake lamps red only when braking, in their own colour", (_, build) => {
      const cruising = lamps((m) => build(m, false, 0)), stopping = lamps((m) => build(m, true, 0));
      expect(cruising.length).toBeGreaterThan(0);
      expect(bright(cruising, red)).toBe(0);
      expect(bright(stopping, red)).toBeGreaterThan(bright(cruising, red));
    });

  it("flashes both sides of each vehicle after a collision", () => {
    const build = [(m: MeshSink) => cityCar(m, "#c04050", undefined, false, 2),
      (m: MeshSink) => cityVan(m, undefined, false, 2), (m: MeshSink) => cityTaxi(m, undefined, false, 2)];
    for (const draw of build) {
      const both = lamps(draw).filter(({ css }) => amber(css.match(/\d+/g)!.map(Number)));
      expect(both.some(({ z }) => z < 0)).toBe(true);
      expect(both.some(({ z }) => z > 0)).toBe(true);
    }
  });

  it("blinks only the indicators on the side the car turns to", () => {
    const right = lamps((m) => cityCar(m, "#c04050", undefined, false, 1)).filter(({ css }) => amber(css.match(/\d+/g)!.map(Number)));
    expect(right.length).toBeGreaterThan(0);
    expect(right.every(({ z }) => z > 0)).toBe(true);
    expect(bright(lamps((m) => cityCar(m, "#c04050", undefined, false, 0)), amber)).toBe(0);
  });
});

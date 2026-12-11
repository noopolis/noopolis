import { describe, expect, it } from "vitest";
import { PERSON_HEIGHT_M, PERSON_MODEL_HEIGHT } from "../../../shared/layout/index.ts";
import type { CityMesh } from "../../../shared/three/index.ts";
import { RESIDENT_SCALE } from "../layout/city-map-levels.ts";
import { TRAM_WIRE } from "./city-detail-rails.ts";
import { carKind, doorPositions, setCarMesh } from "./train-car-mesh.ts";
import { carLength, setLength } from "./train-sets.ts";
import { TRANSIT_SETS, transitSetOf } from "./transit-sets.ts";

const extent = (mesh: CityMesh, axis: number): [number, number] => {
  let lo = Infinity, hi = -Infinity;
  for (const face of mesh.faces) for (const p of face.points) { lo = Math.min(lo, p[axis]!); hi = Math.max(hi, p[axis]!); }
  return [lo, hi];
};

describe("transit sets", () => {
  it("measure up to the real fleets", () => {
    expect(setLength(TRANSIT_SETS["gvb-15g"])).toBeCloseTo(30.0, 1);
    expect(setLength(TRANSIT_SETS["bvg-flexity"])).toBeCloseTo(30.8, 1);
    for (const set of Object.values(TRANSIT_SETS)) {
      expect(set.width, set.model).toBeGreaterThanOrEqual(2.3);
      expect(set.width, set.model).toBeLessThanOrEqual(2.65);
      expect(set.height, set.model).toBeGreaterThan(3.2);
      expect(set.height, set.model).toBeLessThan(3.8);
      expect(extent(setCarMesh(set, "middle"), 1)[1], set.model).toBeCloseTo(set.height + .12, 0);
    }
  });

  it("stand at full size beside the people who ride them", () => {
    const draw = transitSetOf("amsterdam", "tram", "tram", RESIDENT_SCALE)!;
    expect(draw.set.model).toBe("gvb-15g");
    // A 30 m tram is 30 / 1.72 people long, as a drawn person stands.
    const person = PERSON_MODEL_HEIGHT * RESIDENT_SCALE, tram = setLength(draw.set) * draw.unit;
    expect(tram / person).toBeCloseTo(30 / PERSON_HEIGHT_M, 1);
    expect(transitSetOf("berlin", "yellow-tram", "tram", RESIDENT_SCALE)?.set.model).toBe("bvg-flexity");
    expect(transitSetOf("buenos-aires-almagro", "metro-large", "subway", RESIDENT_SCALE)?.set.model).toBe("subte-200");
    expect(transitSetOf("florence", "sirio-tram", "tram", RESIDENT_SCALE)).toBeUndefined();
  });

  it("press the raised pantograph to the street's tram wire", () => {
    for (const model of ["gvb-15g", "bvg-flexity"] as const) {
      const draw = transitSetOf(model === "gvb-15g" ? "amsterdam" : "berlin", model === "gvb-15g" ? "tram" : "yellow-tram", "tram", RESIDENT_SCALE)!;
      const set = draw.set, index = set.pantographs[0]!, kind = carKind(set, index);
      expect(kind.raised).toBe("up");
      const top = extent(setCarMesh(set, kind.role, kind.raised), 1)[1];
      expect(Math.abs(top * draw.unit - TRAM_WIRE), model).toBeLessThan(.03);
    }
  });

  it("open a door on every module of a low-floor tram", () => {
    const set = TRANSIT_SETS["gvb-15g"];
    const doors = Array.from({ length: set.cars }, (_, i) => doorPositions(set, carLength(set, i)).length).reduce((a, b) => a + b, 0);
    expect(doors).toBe(5);
  });
});

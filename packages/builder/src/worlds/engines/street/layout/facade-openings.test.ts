import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { streetMesh } from "./city-blocks.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";

function extents(faces: readonly { points: readonly (readonly number[])[] }[]) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const f of faces) {
    assert.ok(f.points.length >= 3);
    for (const p of f.points) {
      for (let i = 0; i < 3; i++) {
        const v = p[i] ?? NaN;
        assert.ok(Number.isFinite(v));
        min[i] = Math.min(min[i] ?? Infinity, v);
        max[i] = Math.max(max[i] ?? -Infinity, v);
      }
    }
  }
  return { min, max };
}

test("framedWindow emits recessed glass, protruding sill, mullions, and stays outside wall plane", () => {
  for (const axis of ["z", "x"] as const) {
    for (const out of [1, -1] as const) {
      const m = citySolids();
      const wallPos = out * 2;
      framedWindow(m, {
        axis,
        wallPos,
        out,
        along: 0.5,
        y: 1.0,
        width: 0.6,
        height: 0.7,
        frame: "#eee0bd",
        sill: "#d4c39e",
        glass: "#617e83",
        lit: true,
        mullions: "cross",
      });

      assert.ok(m.faces.length >= 23, "expected sill, lintel, 2 jambs, glass, and cross mullions");
      assert.ok(m.vertexCount <= 160, `window vertex count should stay lean, got ${m.vertexCount}`);
      assert.ok(m.faces.some((f) => f.paint.emissive), "lit window should emit emissive glass");

      const { min, max } = extents(m.faces);
      const normalAxis = axis === "z" ? 2 : 0;
      const alongAxis = axis === "z" ? 0 : 2;
      // Never penetrates behind the wall face; projects outward to the sill depth.
      if (out > 0) {
        assert.ok((min[normalAxis] ?? 0) > wallPos);
        assert.ok((max[normalAxis] ?? 0) > wallPos + 0.09);
        assert.ok((max[normalAxis] ?? 0) < wallPos + 0.14);
      } else {
        assert.ok((max[normalAxis] ?? 0) < wallPos);
        assert.ok((min[normalAxis] ?? 0) < wallPos - 0.09);
        assert.ok((min[normalAxis] ?? 0) > wallPos - 0.14);
      }
      // Vertical bounds match [y, y + height].
      assert.ok(Math.abs((min[1] ?? 0) - 1.0) < 0.001);
      assert.ok(Math.abs((max[1] ?? 0) - 1.7) < 0.001);
      // Sill overhangs slightly past nominal width without blowing out the wall bay.
      assert.ok((max[alongAxis] ?? 0) - (min[alongAxis] ?? 0) > 0.6);
      assert.ok((max[alongAxis] ?? 0) - (min[alongAxis] ?? 0) < 0.75);
    }
  }
});

test("framedWindow mullion patterns and unlit glass sheen behave as specified", () => {
  const countFor = (mullions: "cross" | "horizontal" | "vertical" | "none", lit: boolean) => {
    const m = citySolids();
    framedWindow(m, {
      axis: "z",
      wallPos: 1.5,
      out: 1,
      along: 0,
      y: 1,
      width: 0.5,
      height: 0.6,
      frame: "#f1dfb4",
      glass: "#66868a",
      lit,
      mullions,
    });
    return { faces: m.faces.length, emissive: m.faces.some((f) => f.paint.emissive) };
  };

  const noneUnlit = countFor("none", false);
  const horizUnlit = countFor("horizontal", false);
  const crossUnlit = countFor("cross", false);
  const crossLit = countFor("cross", true);

  assert.equal(noneUnlit.emissive, false);
  assert.equal(crossLit.emissive, true);
  assert.equal(horizUnlit.faces, noneUnlit.faces + 1);
  assert.equal(crossUnlit.faces, noneUnlit.faces + 2);
  // Unlit windows add 1 subtle glass sheen quad compared to lit windows.
  assert.equal(crossUnlit.faces, crossLit.faces + 1);
});

test("framedDoor differentiates residential, commercial, and roman entries within opening bounds", () => {
  const build = (style: "residential" | "commercial" | "roman", width: number, height: number) => {
    const m = citySolids();
    framedDoor(m, {
      axis: "z",
      wallPos: 2.0,
      out: 1,
      along: 0,
      y: 0.5,
      width,
      height,
      style,
      leaf: "#4d6766",
      frame: "#eee0bd",
      lit: true,
    });
    return m;
  };

  const residential = build("residential", 0.6, 1.02);
  const commercial = build("commercial", 1.18, 1.05);
  const roman = build("roman", 0.68, 1.08);

  assert.ok(commercial.faces.length > residential.faces.length, "commercial double door should emit twin leaves and handles");
  assert.ok(residential.faces.some((f) => f.paint.emissive), "residential door should include lit half-glass / transom");
  assert.ok(commercial.faces.some((f) => f.paint.emissive), "commercial door should include lit glazing");
  assert.equal(roman.faces.some((f) => f.paint.emissive), false, "roman timber door has solid coffered panels");

  for (const [mesh, height, maxDepth] of [
    [residential, 1.02, 0.2],
    [commercial, 1.05, 0.25],
    [roman, 1.08, 0.2],
  ] as const) {
    const { min, max } = extents(mesh.faces);
    assert.ok((min[2] ?? 0) > 2.0, "door geometry stays strictly outside wall plane");
    assert.ok((max[2] ?? 0) < 2.0 + maxDepth, "threshold projection stays compact");
    assert.ok(Math.abs((min[1] ?? 0) - 0.5) < 0.001, "threshold starts at door base y");
    assert.ok(Math.abs((max[1] ?? 0) - (0.5 + height)) < 0.001, "lintel finishes at y + height");
  }
});

test("streetMesh buildings keep intact shells and entrances with upgraded facade openings", () => {
  const city = cityLayout(amsterdamGrid(1));
  const mesh = streetMesh(city);
  for (const place of city.places.values()) {
    const b = place as typeof place & {
      shell?: { width: number; depth: number; base: number; height: number; first: number; end: number };
      entrance?: [number, number, number];
    };
    assert.ok(b.shell && b.shell.end > b.shell.first, `building ${place.id} should have non-empty shell span`);
    assert.ok(b.entrance && b.entrance.every(Number.isFinite), `building ${place.id} should keep valid entrance`);
    const owner = mesh.owners.get(place.id);
    assert.ok(owner && owner.faces.length > 0, `building ${place.id} should have owned faces`);
    // Opening projections stay within reasonable trim margin of the building shell.
    assert.ok((owner.max[0] ?? 0) <= place.x + b.shell.width / 2 + 2.5);
    assert.ok((owner.min[0] ?? 0) >= place.x - b.shell.width / 2 - 2.5);
  }
});

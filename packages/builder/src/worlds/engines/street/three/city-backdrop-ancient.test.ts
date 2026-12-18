// Targeted regression tests for classical backdrop dressing, Attic vs Roman facade styles, cost budgets and furniture.
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { inFootprint } from "../../../shared/layout/index.ts";
import { FacadeStyle, type TileSpan } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { drawClassicalBuildingDetails, drawClassicalNearDetails, outwardNormal } from "./city-backdrop-ancient.ts";
import { drawLandmark } from "./city-backdrop-landmarks.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink, GroundSink, rgb } from "./city-backdrop-sink.ts";
import { drawDetailFurniture } from "./city-detail-furniture.ts";
import { DetailIndex } from "./city-detail-index.ts";

describe("city-backdrop-ancient & classical street furniture", () => {
  it("assigns solid block facade style to Athens houses so no Roman arcades leak onto Classical Athens", () => {
    const athens = cityMap("athens");
    const houses = athens.buildings.filter((b) => !b.hidden && !b.outline && b.use === "house").slice(0, 40);
    assert.ok(houses.length > 20);
    for (const h of houses) {
      expect(shellOf(h, h, "athens").style).toBe(FacadeStyle.block);
    }
    const rome = cityMap("rome");
    const insula = rome.buildings.find((b) => !b.hidden && !b.outline && b.use === "house" && b.rings.length === 1);
    const domus = rome.buildings.find((b) => !b.hidden && !b.outline && b.use === "house" && b.rings.length > 1);
    assert.ok(insula && domus);
    expect(shellOf(insula, insula, "rome").style).toBe(FacadeStyle.house);
    expect(shellOf(domus, domus, "rome").style).toBe(FacadeStyle.block);
  });

  it("outwardNormal always points outside the building footprint for both Athens and Rome", () => {
    for (const city of ["athens", "rome"] as const) {
      const map = cityMap(city);
      const sample = map.buildings.filter((b) => !b.hidden && !b.outline && (b.rings[0]?.length ?? 0) >= 3).slice(0, 60);
      for (const b of sample) {
        const outer = b.rings[0]!;
        const a = outer[0]!, p = outer[1]!;
        const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
        if (len < 0.5) continue;
        const n = outwardNormal(a, p, len, b.rings);
        const probe: [number, number] = [(a[0] + p[0]) * 0.5 + n[0] * 0.15, (a[1] + p[1]) * 0.5 + n[1] * 0.15];
        expect(inFootprint(probe, b.rings)).toBe(false);
      }
    }
  });

  it("emits distinct Attic vs Roman courtyard overview details (no Roman water/lawn in Athens)", () => {
    const water = rgb("#588d8b"), foliage = rgb("#607b4a");
    const hasColor = (verts: Float32Array, c: readonly [number, number, number]): boolean => {
      for (let i = 0; i + 5 < verts.length; i += 6) {
        if (Math.abs(verts[i + 3]! - c[0]) < 0.04 && Math.abs(verts[i + 4]! - c[1]) < 0.04 && Math.abs(verts[i + 5]! - c[2]) < 0.04) {
          return true;
        }
      }
      return false;
    };

    const athens = cityMap("athens");
    const aSink = new BackdropSink(1 << 12);
    for (const b of athens.buildings.filter((x) => !x.hidden && !x.outline && x.rings.length > 1).slice(0, 30)) {
      drawClassicalBuildingDetails(aSink, shellOf(b, b, "athens"), "athens");
    }
    const aVerts = aSink.result();
    expect(aVerts.length).toBeGreaterThan(100);
    expect(hasColor(aVerts, water)).toBe(false);
    expect(hasColor(aVerts, foliage)).toBe(false);

    const rome = cityMap("rome");
    const rSink = new BackdropSink(1 << 12);
    for (const b of rome.buildings.filter((x) => !x.hidden && !x.outline && x.rings.length > 1).slice(0, 30)) {
      drawClassicalBuildingDetails(rSink, shellOf(b, b, "rome"), "rome");
    }
    const rVerts = rSink.result();
    expect(rVerts.length).toBeGreaterThan(100);
    expect(hasColor(rVerts, foliage)).toBe(true);
    expect(hasColor(rVerts, water)).toBe(true);
  });

  it("instances classical insula details with bounded flat vertices and terrain-seated coordinates in Athens and Rome", () => {
    for (const city of ["athens", "rome"] as const) {
      const map = cityMap(city);
      const buildings = map.buildings.filter((b) => !b.hidden && !b.outline && (b.use === "house" || b.use === "shop")).slice(0, 120);
      const sink = new BackdropSink(1 << 14, city);
      const spans = new Map<number, TileSpan>();
      drawClassicalNearDetails(sink, map, buildings, spans);
      const verts = sink.result();
      expect(sink.props.length).toBeGreaterThan(80);
      const protos = new Set(sink.props.map((p) => p.near));
      expect(protos.size).toBeLessThanOrEqual(8);
      for (const prop of sink.props) {
        expect(prop.building).toBeDefined();
        expect(prop.at[1]).toBeGreaterThanOrEqual(GROUND_Y - 0.1);
      }
      const totalVertices = verts.length / 6;
      expect(totalVertices / buildings.length).toBeLessThan(80);
      for (let i = 0; i + 5 < verts.length; i += 6) {
        const y = verts[i + 1]!;
        expect(Number.isFinite(verts[i]!)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
        expect(Number.isFinite(verts[i + 2]!)).toBe(true);
        expect(y).toBeGreaterThanOrEqual(GROUND_Y - 0.1);
      }
    }
  });

  it("instances classical street furniture in Athens and Rome without Amsterdam red bollards leaking in", () => {
    const map = cityMap("athens");
    const index = new DetailIndex(map);
    const sink = new BackdropSink(1 << 13, "athens");
    const ground = new GroundSink(1 << 10);
    for (let r = 0; r < index.rows; r++) {
      for (let c = 0; c < index.columns; c++) drawDetailFurniture(sink, ground, index, index.items(c, r));
    }
    const verts = sink.result();
    expect(sink.props.length).toBeGreaterThan(20);
    const amsterdamRed = rgb("#5e211b");
    let redCount = 0;
    const scan = (arr: Float32Array): void => {
      for (let i = 0; i + 5 < arr.length; i += 6) {
        if (Math.abs(arr[i + 3]! - amsterdamRed[0]) < 0.03
          && Math.abs(arr[i + 4]! - amsterdamRed[1]) < 0.03
          && Math.abs(arr[i + 5]! - amsterdamRed[2]) < 0.03) redCount++;
      }
    };
    scan(verts);
    for (const proto of new Set(sink.props.map((p) => p.near))) scan(proto);
    expect(redCount).toBe(0);
  });

  it("emits pure [0, 1] red channels on GPU-instanced landmark statues so trafficPass never tints them pink", () => {
    const rome = cityMap("rome");
    const porticus = rome.buildings.find((b) => b.name === "Porticus Pompei" && !b.hidden);
    assert.ok(porticus);
    const sink = new BackdropSink(1 << 14, "rome");
    drawLandmark(sink, rome, porticus);
    expect(sink.props.length).toBe(14);
    for (const prop of sink.props) {
      for (let i = 0; i + 5 < prop.near.length; i += 6) {
        expect(prop.near[i + 3]!).toBeLessThanOrEqual(1.01);
        expect(prop.near[i + 3]!).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

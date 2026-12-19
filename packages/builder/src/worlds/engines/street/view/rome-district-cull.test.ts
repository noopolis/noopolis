// Verifies per-district base-mesh culling, Tiber riverbed water clearance, and lazy painting atlas decoding:
// 1. Viewing Campus Martius (campus-block) submits ZERO Transtiberim triangles (main pass and shadow pass).
// 2. Depressed Tiber riverbed sits strictly below WATER_Y around Tiber Island so water is never dry.
// 3. Decal-only inscriptions (Rome street view) never trigger eager ancient-paintings-atlas decoding.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { asMesh, PaintingSurfaces } from "../../../shared/three/index.ts";
import { cullBaseSpans } from "../../../shared/view/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { WATER_Y } from "../layout/city-map-levels.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { cityById } from "../layout/city-registry.ts";
import { streetContext } from "../layout/street-paths-context.ts";
import { GroundSink } from "../three/city-backdrop-sink.ts";
import { drawTerrainLand } from "../three/city-backdrop-terrain.ts";
import { groundPalette, Layer, LAYERS } from "../three/city-ground-layers.ts";
import type { AxisView } from "../../../shared/layout/index.ts";

function orthoCameraAt(cx: number, cz: number, scale: number, w = 1440, h = 900): AxisView {
  // Standard 3/4 isometric view looking toward (cx, 0, cz).
  const right: [number, number, number] = [0.7071, 0, 0.7071];
  const down: [number, number, number] = [-0.4082, -0.8165, 0.4082];
  const front: [number, number, number] = [-0.5774, 0.5774, 0.5774];
  const ox = w / 2 - (cx * right[0] + cz * right[2]) * scale;
  const oy = h / 2 - (cx * down[0] + cz * down[2]) * scale;
  return { right, down, front, scale, ox, oy, w, h };
}

describe("per-district culling, Tiber water, and lazy painting atlas budgets", () => {
  it("submits zero Transtiberim base triangles (main or shadow) when viewing Campus Martius", () => {
    const scene = cityMapScene(romeSociety(), false, false);
    const mesh = asMesh(scene.mesh);
    const spans = mesh.culledSpans ?? [];
    assert.ok(spans.length >= 40, `expected per-place culledSpans, got ${spans.length}`);
    const trSpans = spans.filter((s) => s.district === "transtiberim");
    assert.ok(trSpans.length >= 10, `expected Transtiberim spans, got ${trSpans.length}`);

    // Camera framed on Pantheon / Campus Martius block (same pose class as campus-block perf control).
    const city = cityById("rome");
    const [cx, cz] = city.projection.project(41.89861, 12.47683);
    const cam = orthoCameraAt(cx, cz, 5.5);
    const sun: [number, number, number] = [0.45, 0.75, 0.48];
    const culled = cullBaseSpans(mesh, cam, mesh.vertices.length / 6, sun);

    const overlaps = (ranges: readonly (readonly [number, number])[], from: number, end: number): boolean =>
      ranges.some(([a, b]) => Math.min(b, end) > Math.max(a, from));

    let trVisibleVerts = 0, trShadowVerts = 0;
    for (const s of trSpans) {
      if (overlaps(culled.visible, s.first, s.end)) trVisibleVerts += s.end - s.first;
      if (overlaps(culled.shadow, s.first, s.end)) trShadowVerts += s.end - s.first;
    }
    assert.equal(trVisibleVerts, 0, `Campus Martius view must draw 0 Transtiberim vertices, got ${trVisibleVerts}`);
    assert.equal(trShadowVerts, 0, `Campus Martius view must cast 0 Transtiberim shadow vertices, got ${trShadowVerts}`);

    // Verify Aventine also submits ZERO base triangles (main or shadow) from both Campus Martius and Transtiberim!
    const avSpans = spans.filter((s) => s.district === "aventine");
    assert.ok(avSpans.length >= 10, `expected Aventine spans, got ${avSpans.length}`);
    let avCmVis = 0, avCmShad = 0;
    for (const s of avSpans) {
      if (overlaps(culled.visible, s.first, s.end)) avCmVis += s.end - s.first;
      if (overlaps(culled.shadow, s.first, s.end)) avCmShad += s.end - s.first;
    }
    assert.equal(avCmVis, 0, `Campus Martius view must draw 0 Aventine vertices, got ${avCmVis}`);
    assert.equal(avCmShad, 0, `Campus Martius view must cast 0 Aventine shadow vertices, got ${avCmShad}`);

    const [tx, tz] = city.projection.project(41.88911, 12.47352);
    const trCam = orthoCameraAt(tx, tz, 5.5);
    const trCulled = cullBaseSpans(mesh, trCam, mesh.vertices.length / 6, sun);
    let avTrVis = 0, avTrShad = 0;
    for (const s of avSpans) {
      if (overlaps(trCulled.visible, s.first, s.end)) avTrVis += s.end - s.first;
      if (overlaps(trCulled.shadow, s.first, s.end)) avTrShad += s.end - s.first;
    }
    assert.equal(avTrVis, 0, `Transtiberim view must draw 0 Aventine vertices, got ${avTrVis}`);
    assert.equal(avTrShad, 0, `Transtiberim view must cast 0 Aventine shadow vertices, got ${avTrShad}`);

    // Verify Campus Martius itself IS visible from this pose!
    const cmSpans = spans.filter((s) => s.district === "campus-martius");
    const cmVisible = cmSpans.filter((s) => overlaps(culled.visible, s.first, s.end)).length;
    assert.ok(cmVisible >= 3, `Campus Martius pose must keep local district buildings visible (got ${cmVisible})`);
  });

  it("depresses the Tiber channel riverbed strictly below WATER_Y around Tiber Island", () => {
    const city = cityById("rome");
    const map = cityMap("rome");
    const [ix, iz] = city.projection.project(41.8906, 12.4774);
    const box: [number, number, number, number] = [ix - 80, ix + 80, iz - 80, iz + 80];
    const sink = new GroundSink(LAYERS, 1 << 12, map.groundNormal);
    drawTerrainLand(sink, Layer.land, map, box, groundPalette("rome").land);
    const { ground } = sink.result();
    // 10 floats/vertex on terrain (x, y, z, r, g, b, surface, nx, ny, nz).
    let wetSamples = 0, dryAboveWater = 0;
    for (let i = 0; i + 9 < ground.length; i += 10) {
      const y = ground[i + 1]!;
      if (y < WATER_Y - 0.5) wetSamples++;
      else if (y > WATER_Y + 0.5) dryAboveWater++;
    }
    assert.ok(wetSamples > 100, `Tiber channel around island must have depressed riverbed vertices (< WATER_Y), got ${wetSamples}`);
    assert.ok(dryAboveWater > 100, `Tiber Island and riverbanks must stay dry above WATER_Y, got ${dryAboveWater}`);
  });

  it("defers ancient-paintings-atlas decoding when only decal inscriptions are ensured", () => {
    const surfaces = new PaintingSurfaces();
    surfaces.ensure({} as never, { key: "rome:16", inscriptions: [], credits: [] }, false);
    assert.equal(surfaces.pending(), false, "decal-only ensure(needsArt=false) must not eagerly fetch ancient-paintings-atlas");
    surfaces.dispose();
  });

  it("keeps streetContext mesh-free and locates place entrances without building interior floor meshes", () => {
    const ctx = streetContext(romeSociety())();
    assert.ok(ctx, "Rome streetContext resolves");
    assert.equal(ctx.city.mesh.vertexCount, 0, "compile-worker streetContext must skip 3D landmark mesh generation");
    const circus = ctx.city.buildings.get("circus-maximus");
    assert.ok(circus, "Circus Maximus exists in Rome streetContext");
    let floorsRead = 0;
    Object.defineProperty(circus.plan, "floors", { get() { floorsRead++; return []; }, configurable: true });
    const anchor = ctx.locate("circus-maximus", "");
    assert.equal(anchor.siteId, "circus-maximus");
    assert.ok(!anchor.offstage && anchor.door, "exterior door resolves for walk-node binding");
    assert.equal(floorsRead, 0, "empty-agentId locate must never trigger lazy interior floor planning");
  });
});

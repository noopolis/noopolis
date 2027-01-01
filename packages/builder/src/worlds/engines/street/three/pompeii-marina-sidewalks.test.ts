// Regression guards for Porta Marina, raised ancient sidewalks, sloped terrain kerbs and Bay of Naples horizon
// (defects 4d, 6a, 6b, 6c, 7a).
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { groundFragmentShader, groundTerrainFragmentShader, terrainGroundFloats } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import { drawMarina } from "../layout/pompeii-landmark-square.ts";
import { buildHorizonDraw } from "./city-backdrop-horizon.ts";
import { BackdropSink, GroundSink } from "./city-backdrop-sink.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { drawDetailWays, SIDEWALK_Y } from "./city-detail-streets.ts";
import { Layer, LAYERS } from "./city-ground-layers.ts";
import { drawGroundWays, junctionsOf } from "./city-ground-ways.ts";
import { junctionCores } from "./city-junction-cores.ts";
import { cityPalette } from "./city-palettes.ts";

const map = cityMap("pompeii");

function buildDetailIndex(): DetailIndex {
  const index = new DetailIndex(map);
  const pal = cityPalette("pompeii").ground;
  index.junctionCores = junctionCores(junctionsOf(map.ways, pal, "pompeii"), cityRoadNorms("pompeii").kerbRadiusU);
  return index;
}

test("Porta Marina double-arch spandrels use uniform tuff stone with no alternating vertical stripes", () => {
  const marina = map.buildings.find((b) => b.name === "Porta Marina");
  assert.ok(marina, "Porta Marina building found");
  const m = citySolids();
  drawMarina(m, map, marina);
  // Every spandrel face emitted by barrelVault is a vertical 4-point quad whose bottom two points have different Y
  // along the arch intrados and whose top two points share the crown Y.
  const spandrelColors = new Set<string>();
  let spandrelCount = 0;
  for (const face of m.faces) {
    if (face.points.length !== 4) continue;
    const ys = face.points.map((p) => p[1]!);
    const maxY = Math.max(...ys), minY = Math.min(...ys);
    const topCount = ys.filter((y) => Math.abs(y - maxY) < 1e-4).length;
    if (topCount === 2 && maxY - minY > 0.05 && Math.abs(ys[0]! - ys[1]!) > 1e-4) {
      spandrelCount++;
      spandrelColors.add(face.paint.css);
    }
  }
  assert.ok(spandrelCount >= 48, `found ${spandrelCount} spandrel quads across Porta Marina portals`);
  // Two sides (outer light 0.96 and inner light 0.80) of uniform stone -> at most 2 shades, never alternating limestone/tuff.
  assert.ok(spandrelColors.size <= 2, `spandrels must not alternate colours (got ${[...spandrelColors].join(", ")})`);
});

test("Porta Marina sloped approach kerb faces hug terrain endpoints without floating", () => {
  const index = buildDetailIndex();
  const sink = new BackdropSink(4096);
  const ground = new GroundSink(LAYERS, 1 << 14);
  // Collect tiles covering the Via Marina approach (-206..-188, 108..122).
  for (let r = 0; r < index.rows; r++) {
    for (let c = 0; c < index.columns; c++) {
      const items = index.items(c, r);
      if (!items) continue;
      const [l, ri, n, f] = items.square;
      if (ri < -206 || l > -188 || f < 108 || n > 122) continue;
      drawDetailWays(sink, ground, index, items);
    }
  }
  const verts = sink.result();
  const topY = SIDEWALK_Y + 0.09, lift = terrainLayerLift(Layer.sidewalk);
  let checked = 0;
  for (let i = 0; i < verts.length; i += 6) {
    const x = verts[i]!, y = verts[i + 1]!, z = verts[i + 2]!;
    if (x < -204 || x > -192 || z < 112 || z > 118) continue;
    const expectedTop = topY + map.groundOffset(x, z) + lift;
    // Kerb face vertices sit either at road bottom or kerb top; none may float > 0.06 above expectedTop.
    assert.ok(y <= expectedTop + 0.06, `kerb vertex at (${x.toFixed(1)}, ${z.toFixed(1)}) floats: y=${y.toFixed(3)} vs expectedTop=${expectedTop.toFixed(3)}`);
    checked++;
  }
  assert.ok(checked >= 12, `checked ${checked} kerb face vertices on Via Marina approach`);
});

test("raised sidewalk ribbons stay aligned behind Via dell'Abbondanza and Fortuna Augusta kerbs", () => {
  const index = buildDetailIndex();
  const pal = cityPalette("pompeii").ground;
  const ground = new GroundSink(LAYERS, 1 << 14);
  const detail = new BackdropSink(4096);
  const abbeyWays = map.ways.filter(
    (w) => w.name === "Via dell'Abbondanza" || w.name === "Via di Mercurio" || w.name === "Via delle Terme" || w.name === "Via della Fortuna",
  );
  drawGroundWays(ground, index, abbeyWays, () => undefined, pal, map);
  for (let r = 0; r < index.rows; r++) {
    for (let c = 0; c < index.columns; c++) {
      const items = index.items(c, r);
      if (!items) continue;
      const [l, ri, n, f] = items.square;
      if ((ri >= -76 && l <= -64 && f >= 66 && n <= 76) || (ri >= -158 && l <= -148 && f >= 8 && n <= 16)) {
        drawDetailWays(detail, ground, index, items);
      }
    }
  }
  const groundData = ground.result();
  const swStart = groundData.layers[Layer.sidewalk]!, swEnd = groundData.layers[Layer.sidewalk + 1]!;
  type Tri2 = readonly [number, number, number, number, number, number];
  const swTris: Tri2[] = [];
  for (let i = swStart; i < swEnd; i += 3) {
    const o0 = i * 7, o1 = (i + 1) * 7, o2 = (i + 2) * 7;
    swTris.push([
      groundData.ground[o0]!, groundData.ground[o0 + 2]!,
      groundData.ground[o1]!, groundData.ground[o1 + 2]!,
      groundData.ground[o2]!, groundData.ground[o2 + 2]!,
    ]);
  }
  const onSlab = (px: number, pz: number): boolean => swTris.some(([ax, az, bx, bz, cx, cz]) => {
    const s1 = (bx - ax) * (pz - az) - (bz - az) * (px - ax);
    const s2 = (cx - bx) * (pz - bz) - (cz - bz) * (px - bx);
    const s3 = (ax - cx) * (pz - cz) - (az - cz) * (px - cx);
    return (s1 >= -1e-4 && s2 >= -1e-4 && s3 >= -1e-4) || (s1 <= 1e-4 && s2 <= 1e-4 && s3 <= 1e-4);
  });
  // Confirm sidewalk slab covers Via di Mercurio cleanly right up to the Fortuna Augusta junction (-153.4, 10.75).
  assert.ok(onSlab(-153.4, 10.75), "sidewalk ribbon continues cleanly beside Fortuna Augusta junction");

  // Confirm every 3D kerb block near Via dell'Abbondanza and Fortuna Augusta has a sidewalk slab right behind it.
  const kerbs = detail.props.filter(
    (p) => p.provenance?.source && (
      (p.at[0] >= -76 && p.at[0] <= -64 && p.at[2] >= 68 && p.at[2] <= 75)
      || (p.at[0] >= -157 && p.at[0] <= -150 && p.at[2] >= 9 && p.at[2] <= 15)
    ),
  );
  assert.ok(kerbs.length >= 14, `found ${kerbs.length} kerb blocks near Abbondanza and Fortuna junctions`);
  for (const kerb of kerbs) {
    const [kx, , kz] = kerb.at;
    const ny = Math.cos(kerb.yaw), nx = -Math.sin(kerb.yaw);
    const hasSlab = onSlab(kx + nx * 0.25, kz + ny * 0.25) || onSlab(kx - nx * 0.25, kz - ny * 0.25);
    assert.ok(hasSlab, `kerb block at (${kx.toFixed(1)}, ${kz.toFixed(1)}) has no sidewalk slab behind it`);
  }
});

test("Bay of Naples outer horizon fades into coastal blue mist and terrain sea does not reflect canal brick", () => {
  const horizon = buildHorizonDraw(map)!;
  const v = horizon.vertices.read();
  let farSea = 0;
  for (let i = 0; i < v.length; i += terrainGroundFloats) {
    const x = v[i]!, z = v[i + 2]!, r = v[i + 3]!, g = v[i + 4]!, b = v[i + 5]!;
    if (x < -4000 && z > 0 && z < 300) {
      farSea++;
      assert.ok(b > r + 0.08, `far Bay of Naples vertex at x=${x.toFixed(0)} should stay coastal blue, not olive-grey (${r.toFixed(2)},${g.toFixed(2)},${b.toFixed(2)})`);
    }
  }
  assert.ok(farSea > 0, "checked far Bay of Naples horizon vertices");
  assert.ok(!groundTerrainFragmentShader.includes("vec3(.26,.17,.13)"), "terrain horizon sea reflects sky mist, not Amsterdam brick");
  assert.ok(groundFragmentShader.includes("vec3(.26,.17,.13)"), "flat Amsterdam shader remains unchanged");
});

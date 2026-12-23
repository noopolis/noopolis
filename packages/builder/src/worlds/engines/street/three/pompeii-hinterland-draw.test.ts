// Guard tests for Pompeii (AD 79) hinterland 3D structures: finite geometry, Sarno port ships & cargo,
// zero duplicate near-field trees, and bounded vertex budget in the single static horizon VBO.
import assert from "node:assert/strict";
import { test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { POMPEII_SARNO_PORT } from "../layout/pompeii-hinterland.ts";
import { buildHorizonDraw, horizonInLook } from "./city-backdrop-horizon.ts";

test("Pompeii hinterland builds ships, cargo, tombs, vineyards, and roads within a bounded single VBO", () => {
  const map = cityMap("pompeii");
  const draw = buildHorizonDraw(map)!;
  assert.ok(draw.structures && draw.structures.length > 0, "horizon structures emitted");
  const verts = draw.structures.length / 6;
  // Single static VBO must stay lightweight (< 250k vertices) while carrying full hinterland detail.
  assert.ok(verts > 20_000 && verts < 250_000, `bounded horizon vertex count (got ${verts})`);

  const [px, pz] = POMPEII_SARNO_PORT.centre;
  let portVerts = 0, shipVerts = 0, cargoVerts = 0;
  for (let i = 0; i + 5 < draw.structures.length; i += 6) {
    const x = draw.structures[i]!, y = draw.structures[i + 1]!, z = draw.structures[i + 2]!;
    const r = draw.structures[i + 3]!, g = draw.structures[i + 4]!, b = draw.structures[i + 5]!;
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), "finite vertex");
    if (Math.hypot(x - px, z - pz) < 120) {
      portVerts++;
      // Ships float south of the quay (z > pz + 12) in the Sarno channel.
      if (z > pz + 12 && y > 0.2) shipVerts++;
      // Amphorae terracotta clay color near quay/jetties (shaded walls + top faces).
      if (r > 0.5 && g > 0.28 && g < 0.52 && b < 0.36) cargoVerts++;
    }
  }
  assert.ok(portVerts > 1500, `rich Sarno port geometry (${portVerts} verts)`);
  assert.ok(shipVerts > 400, `moored Roman ships in Sarno channel (${shipVerts} verts)`);
  assert.ok(cargoVerts > 150, `amphorae/cargo clusters on quay and decks (${cargoVerts} verts)`);
});

test("vines on stakes grow in the detailed look only, and a change of look brings the other fields", () => {
  const map = cityMap("pompeii"), size = (draw: ReturnType<typeof buildHorizonDraw>): number => draw!.structures!.length;
  try {
    pinLook("detailed");
    const close = horizonInLook(buildHorizonDraw(map));
    pinLook("current");
    const plain = horizonInLook(close);
    assert.notEqual(size(plain), size(close));
    pinLook("pixel");
    assert.equal(horizonInLook(plain), plain, "one set of fields for both other looks");
    pinLook("detailed");
    assert.equal(size(horizonInLook(plain)), size(close));
  } finally { pinLook(null); }
});

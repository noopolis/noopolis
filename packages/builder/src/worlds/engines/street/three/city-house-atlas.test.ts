import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { finishSteps } from "../../../core/index.ts";
import { decodeRgbBase64, fillRing, houseInkMapSteps, houseInks, orderedHousePolygons } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";

const digest = (data: Uint8Array): string => createHash("sha256").update(data).digest("hex");

for (const city of ["amsterdam", "berlin"]) test(`sliced house color atlases preserve ${city}'s pixels`, () => {
  const map = cityMap(city);
  const payload = JSON.parse(readFileSync(path.resolve(import.meta.dirname, `../../../../../../registry/cities/${city}/house-colors.json`), "utf8")) as { wall: string; trim: string };
  const extent = (ring: readonly (readonly [number, number])[] | undefined): number => {
    if (!ring || ring.length < 3) return 0;
    const xs = ring.map(([x]) => x), zs = ring.map(([, z]) => z);
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs));
  };
  const original = [...map.buildings].sort((a, b) => extent(b.rings[0]) - extent(a.rings[0]));
  const ordered = finishSteps(orderedHousePolygons(map.buildings));
  assert.deepEqual(ordered.map(({ index }) => index), original.map(({ index }) => index));
  const layers = city === "amsterdam" ? [[payload.wall, 2048], [payload.trim, 1024]] as const : [[payload.wall, 2048]] as const;
  const [minX, maxX, minZ, maxZ] = map.bounds;
  for (const [encoded, size] of layers) {
    const bytes = decodeRgbBase64(encoded), { inks, own } = houseInks(bytes);
    const old = new Uint16Array(size * (size + Math.ceil(inks.length * 2 / size)));
    const sx = size / Math.max(1e-3, maxX - minX), sz = size / Math.max(1e-3, maxZ - minZ);
    for (const { index, rings: [ring] } of original) if (own[index] && ring && ring.length > 2)
      fillRing(old, size, ring.map(([x, z]) => [(x - minX) * sx, (z - minZ) * sz] as const), own[index]);
    inks.forEach((value, ink) => old.set([value & 0xffff, value >> 16], size * size + ink * 2));
    const steps = houseInkMapSteps(map.bounds, ordered, bytes, size);
    let next = steps.next(), yields = 0;
    while (!next.done) { yields++; next = steps.next(); }
    const texture = next.value;
    assert.equal(yields, ordered.length);
    assert.equal(digest(texture.image.data as Uint8Array), digest(new Uint8Array(old.buffer)));
    texture.dispose();
  }
}, 30_000);

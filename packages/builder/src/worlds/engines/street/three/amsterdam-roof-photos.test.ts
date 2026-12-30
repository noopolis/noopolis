import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { facadeFloats } from "../../../shared/three/index.ts";
import { cityMap, loadCityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityById } from "../layout/city-registry.ts";
import { cityBackdrop } from "./city-backdrop.ts";

const AMS_DIR = path.resolve(import.meta.dirname, "../../../../../../registry/cities/amsterdam");

// Standard Dutch RD (EPSG:28992) to WGS84 polynomial (Kadaster/NSGI) for verifying whole-house RD tile ownership.
function rdToWgs84(x: number, y: number): [number, number] {
  const dx = (x - 155000) * 1e-5, dy = (y - 463000) * 1e-5;
  const lat = 52.15517440 + (3235.65389 * dy - 32.58297 * dx * dx - 0.2475 * dy * dy - 0.84978 * dx * dx * dy - 0.0655 * dy * dy * dy - 0.01709 * dx * dx * dy * dy - 0.00738 * dx + 0.0053 * dx * dx * dx * dx - 0.00039 * dx * dx * dy * dy * dy + 0.00033 * dx * dx * dx * dx * dy - 0.00012 * dx * dy) / 3600;
  const lon = 5.38720621 + (5260.52916 * dx + 105.94684 * dx * dy + 2.45656 * dx * dy * dy - 0.81885 * dx * dx * dx + 0.05594 * dx * dy * dy * dy - 0.05607 * dx * dx * dx * dy + 0.01199 * dy - 0.00256 * dx * dx * dx * dy * dy + 0.00128 * dx * dy * dy * dy * dy + 0.00022 * dy * dy - 0.00022 * dx * dx + 0.00026 * dx * dx * dx * dx * dx) / 3600;
  return [lat, lon];
}

describe("Amsterdam shipped roof photos", () => {
  it("places every shipped pilot body on the drawn roof mesh of all 474 houses, owns every roof whole, and gates cityBackdrop to Amsterdam", async () => {
    await loadCityMap("amsterdam");
    const map = cityMap("amsterdam"), bd = cityBackdrop(map, new Set());
    expect(bd.roofPhotos).toEqual({ city: "amsterdam" });
    expect(cityBackdrop({ ...map, city: "berlin" }, new Set()).roofPhotos).toBeUndefined();

    const index = JSON.parse(readFileSync(path.join(AMS_DIR, "roof-photos.json"), "utf8")) as {
      unit: number; tiles: { id: string; box: [number, number, number, number]; photo: string; far?: string; bodies: string }[];
    };
    const pilot = index.tiles.find((t) => t.id === "120800_487600")!;
    expect(pilot).toBeDefined();
    const U = index.unit || 2.4;
    const bodiesFile = JSON.parse(readFileSync(path.join(AMS_DIR, "roof-photos", pilot.bodies), "utf8")) as {
      box: [number, number, number, number]; bodies: number[][];
    };
    expect(bodiesFile.bodies.length).toBeGreaterThan(200);

    // Whole-house ownership: every building whose centroid falls in RD 120800..121200, 487600..488000 sits completely inside pilot.box.
    const P = cityById("amsterdam").projection;
    const at = (rx: number, ry: number): [number, number] => { const [lat, lon] = rdToWgs84(rx, ry); return P.project(lat, lon); };
    const go = at(121600, 487200), ge = at(122000, 487200), gn = at(121600, 487600);
    const gex = (ge[0] - go[0]) / 400, gez = (ge[1] - go[1]) / 400, gnx = (gn[0] - go[0]) / 400, gnz = (gn[1] - go[1]) / 400;
    const gdet = gex * gnz - gez * gnx;
    const toRd = (sx: number, sz: number): [number, number] => {
      let rx = 121600 + ((sx - go[0]) * gnz - (sz - go[1]) * gnx) / gdet;
      let ry = 487200 + (gex * (sz - go[1]) - gez * (sx - go[0])) / gdet;
      for (let k = 0; k < 2; k++) {
        const [px, pz] = at(rx, ry);
        rx += ((sx - px) * gnz - (sz - pz) * gnx) / gdet;
        ry += (gex * (sz - pz) - gez * (sx - px)) / gdet;
      }
      return [rx, ry];
    };
    const [bx0, bx1, bz0, bz1] = pilot.box;
    let ownedHouses = 0, clippedHouses = 0;
    for (const b of map.buildings) {
      if (b.hidden || b.outline || b.shed || b.use === "houseboat" || b.use === "station") continue;
      const [cx, cy] = toRd(b.centre[0], b.centre[1]);
      if (Math.floor(cx / 400) * 400 !== 120800 || Math.floor(cy / 400) * 400 !== 487600) continue;
      ownedHouses++;
      for (const ring of b.rings)
        for (const [sx, sz] of ring) if (sx < bx0 + 0.5 || sx > bx1 - 0.5 || sz < bz0 + 0.5 || sz > bz1 - 0.5) clippedHouses++;
    }
    expect(ownedHouses).toBeGreaterThanOrEqual(470);
    expect(clippedHouses).toBe(0);

    // Build exact drawn cityBackdrop house tiles (both flats and facades) and verify every piece on a 5x5 footprint grid.
    while (bd.tiles.prepare && !bd.tiles.prepare()) { /* synchronous prepare */ }
    const houseLvl = bd.tiles.levels[2]!;
    const c0 = Math.floor((bx0 - 12 - bd.tiles.left) / houseLvl.size), c1 = Math.floor((bx1 + 12 - bd.tiles.left) / houseLvl.size);
    const r0 = Math.floor((bz0 - 12 - bd.tiles.near) / houseLvl.size), r1 = Math.floor((bz1 + 12 - bd.tiles.near) / houseLvl.size);
    const grid = new Map<string, number[]>(), tris: number[] = [], step = 2.0;
    const addMesh = (arr: Float32Array | undefined, stride: number) => {
      if (!arr) return;
      for (let i = 0; i + 3 * stride <= arr.length; i += 3 * stride) {
        const ax = arr[i]!, ay = arr[i + 1]!, az = arr[i + 2]!;
        const bx = arr[i + stride]!, by = arr[i + stride + 1]!, bz = arr[i + stride + 2]!;
        const cx = arr[i + 2 * stride]!, cy = arr[i + 2 * stride + 1]!, cz = arr[i + 2 * stride + 2]!;
        const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(denom) < 1e-5) continue;
        const tid = tris.length / 10;
        tris.push(ax, (ay - GROUND_Y) * U, az, bx, (by - GROUND_Y) * U, bz, cx, (cy - GROUND_Y) * U, cz, denom);
        for (let gx = Math.floor(Math.min(ax, bx, cx) / step); gx <= Math.floor(Math.max(ax, bx, cx) / step); gx++)
          for (let gz = Math.floor(Math.min(az, bz, cz) / step); gz <= Math.floor(Math.max(az, bz, cz) / step); gz++) {
            const key = `${gx},${gz}`, bucket = grid.get(key) ?? [];
            if (!bucket.length) grid.set(key, bucket);
            bucket.push(tid);
          }
      }
    };
    for (let c = c0; c <= c1; c++)
      for (let r = r0; r <= r1; r++) {
        if (!houseLvl.box(c, r)) continue;
        const built = houseLvl.build(c, r);
        addMesh(built.flats, 6);
        addMesh(built.facades, facadeFloats);
      }

    const meshHeightAt = (px: number, pz: number): number | null => {
      const bucket = grid.get(`${Math.floor(px / step)},${Math.floor(pz / step)}`);
      if (!bucket) return null;
      let best: number | null = null;
      for (const tid of bucket) {
        const o = tid * 10, ax = tris[o]!, ay = tris[o + 1]!, az = tris[o + 2]!, bx = tris[o + 3]!, by = tris[o + 4]!, bz = tris[o + 5]!;
        const cx = tris[o + 6]!, cy = tris[o + 7]!, cz = tris[o + 8]!, denom = tris[o + 9]!;
        const w1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / denom;
        if (w1 < -1e-4 || w1 > 1.0001) continue;
        const w2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / denom;
        if (w2 < -1e-4 || w1 + w2 > 1.0001) continue;
        const y = w1 * ay + w2 * by + (1 - w1 - w2) * cy;
        if (best === null || y > best) best = y;
      }
      return best;
    };

    const [fx0, , fz0] = bodiesFile.box;
    const steps5 = [-0.5, -0.25, 0, 0.25, 0.5] as const;
    let airGt5cm = 0, sunkGtHalf = 0, noMesh = 0;
    for (const row of bodiesFile.bodies) {
      const cx = fx0 + row[1]! / (U * 100), yM = row[2]! / 100, cz = fz0 + row[3]! / (U * 100);
      const wM = row[4]! / 100, hM = row[5]! / 100, dM = row[6]! / 100, yaw = row[7]! / 1000, pitch = row[8]! / 1000;
      const cyaw = Math.cos(yaw), syaw = Math.sin(yaw), cp = Math.abs(pitch) > 0.001 ? Math.cos(pitch) : 1, sp = Math.abs(pitch) > 0.001 ? Math.sin(pitch) : 0;
      let badAir = false, badSunk = false, badMiss = false;
      for (const fx of steps5)
        for (const fz of steps5) {
          const lx = fx * (wM / U), lz = fz * (dM / U) * cp;
          const zMesh = meshHeightAt(cx + (cyaw * lx - syaw * lz), cz + (syaw * lx + cyaw * lz));
          const yBot = yM - (fz * dM) * sp;
          if (zMesh === null) badMiss = true;
          else { if (yBot - zMesh > 0.05) badAir = true; if (zMesh - yBot > 0.5 * hM) badSunk = true; }
        }
      if (badMiss) noMesh++;
      if (badAir) airGt5cm++;
      if (badSunk) sunkGtHalf++;
    }
    expect({ noMesh, airGt5cm, sunkGtHalf }).toEqual({ noMesh: 0, airGt5cm: 0, sunkGtHalf: 0 });
  }, 15000);
});

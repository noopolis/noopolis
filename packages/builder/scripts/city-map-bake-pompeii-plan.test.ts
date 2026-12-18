// Verifies Pompeii AD 79 plan accuracy: OSM-to-P-LOD street registration, zero attested parcels hidden by
// generated fortification walls, label/width fixes (no mislabelled Aedes of Apollo, complete Via Marina,
// P-LOD measured widths) and corrected P-LOD CC BY attribution.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { inFootprint } from "../src/worlds/shared/layout/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { cityById } from "../src/worlds/engines/street/layout/city-registry.ts";

type Pt = [number, number];

const { projection } = cityById("pompeii");
// Pilot district bbox: lon 14.4822..14.4884, lat 40.7479..40.7512
const [W, S] = projection.point([40.7479, 14.4822]);
const [E, N] = projection.point([40.7512, 14.4884]);
const inDistrict = ([x, z]: Pt): boolean => x >= W && x <= E && z >= N && z <= S;

function sampleStreetClash(scope: "district" | "city"): { totalM: number; insideM: number; pct: number } {
  const map = cityMap("pompeii");
  const visible = map.buildings.filter((b) => !b.hidden && !b.outline && (b.rings[0]?.length ?? 0) >= 3);
  const step = 0.5 / CITY_UNIT; // 0.5 m step
  let total = 0;
  let inside = 0;
  for (const w of map.ways) {
    if ((w.kind !== "main" && w.kind !== "street" && w.kind !== "pedestrian") || w.name === "Forum of Pompeii") continue;
    for (let i = 1; i < w.points.length; i++) {
      const a = w.points[i - 1]!, b = w.points[i]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-4) continue;
      const steps = Math.max(1, Math.ceil(len / step));
      const ds = len / steps;
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        const p: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (scope === "district" && !inDistrict(p)) continue;
        total += ds;
        const hits = visible.some((bld) => {
          const [l, r, n, f] = bld.box;
          return p[0] >= l && p[0] <= r && p[1] >= n && p[1] <= f && inFootprint(p, bld.rings);
        });
        if (hits) inside += ds;
      }
    }
  }
  const totalM = total * CITY_UNIT;
  const insideM = inside * CITY_UNIT;
  return { totalM, insideM, pct: totalM > 0 ? (100 * insideM) / totalM : 0 };
}

test("registered Pompeii streets stay between buildings (< 5% inside buildings in district and citywide)", () => {
  const district = sampleStreetClash("district");
  const city = sampleStreetClash("city");
  assert.ok(district.totalM > 4000, `district street length ${district.totalM.toFixed(0)} m`);
  assert.ok(
    district.pct < 5,
    `district street length inside buildings is ${district.pct.toFixed(1)}% (${district.insideM.toFixed(0)}/${district.totalM.toFixed(0)} m), target < 5%`,
  );
  assert.ok(
    city.pct < 5,
    `citywide street length inside buildings is ${city.pct.toFixed(1)}% (${city.insideM.toFixed(0)}/${city.totalM.toFixed(0)} m), target < 5%`,
  );
});

test("zero attested Pompeii parcels are hidden by fortification walls or settle", () => {
  const map = cityMap("pompeii");
  const hiddenNonWalls = map.buildings.filter((b) => b.hidden && b.use !== "ruin");
  assert.equal(
    hiddenNonWalls.length,
    0,
    `attested buildings hidden by settle: ${hiddenNonWalls.map((b) => b.name ?? `#${b.index}`).join(", ")}`,
  );
  for (const name of [
    "Temple of Venus",
    "Domus of Fabius Rufus",
    "Casa a tre piani",
    "Casa delle colombe",
    "Domus of L. Caecilius Phoebus",
    "Balneae et palaestra",
  ]) {
    const b = map.buildings.find((x) => x.name === name);
    assert.ok(b && !b.hidden, `attested parcel ${name} is present and visible`);
  }
  const portaMarina = map.buildings.find((b) => b.name === "Porta Marina");
  assert.ok(portaMarina && !portaMarina.hidden, "Porta Marina is present and visible");
  const blockingWalls = map.buildings.filter((b) => {
    if (b.hidden || b.use !== "ruin" || b.name) return false;
    const [cx, cz] = b.centre;
    return cx < portaMarina.centre[0] && cz > portaMarina.centre[1] - 12 && Math.hypot(cx - portaMarina.centre[0], cz - portaMarina.centre[1]) < 40;
  });
  assert.equal(
    blockingWalls.length,
    0,
    `generated wall segments block the west approach to Porta Marina: ${blockingWalls.map((b) => `#${b.index}`).join(", ")}`,
  );
});

test("labels, Via Marina extent, and P-LOD measured street widths are baked", () => {
  const map = cityMap("pompeii");
  assert.equal(
    map.buildings.some((b) => b.name === "Aedes of Apollo"),
    false,
    "VII.7.30 is not mislabelled Aedes of Apollo",
  );
  const viaMarina = map.ways.filter((w) => w.name === "Via Marina");
  assert.ok(viaMarina.length >= 1, "Via Marina is baked");
  const vmLenM = viaMarina.reduce((sum, w) => {
    let l = 0;
    for (let i = 1; i < w.points.length; i++) {
      l += Math.hypot(w.points[i]![0] - w.points[i - 1]![0], w.points[i]![1] - w.points[i - 1]![1]);
    }
    return sum + l * CITY_UNIT;
  }, 0);
  assert.ok(vmLenM >= 210, `Via Marina length ${vmLenM.toFixed(1)} m covers western ramp through Porta Marina (>= 210 m)`);
  const minVmX = Math.min(...viaMarina.flatMap((w) => w.points.map((p) => p[0])));
  const [westTargetX] = projection.point([40.74835, 14.4824]);
  assert.ok(minVmX <= westTargetX, "Via Marina reaches west of Porta Marina to district boundary");
  const districtWidths = new Set(
    map.ways
      .filter((w) => (w.kind === "main" || w.kind === "street" || w.kind === "pedestrian") && w.name && w.name !== "Forum of Pompeii"
        && w.points.some(inDistrict))
      .map((w) => Math.round((w.width ?? 0) * CITY_UNIT * 10) / 10),
  );
  assert.ok(districtWidths.size >= 8, `measured street widths produce >= 8 distinct widths, got ${districtWidths.size}`);
});

test("P-LOD licence is credited as CC BY (not CC0) in map attribution, README and sources doc", () => {
  const map = cityMap("pompeii");
  assert.match(map.attribution, /P-LOD.*CC BY/i);
  assert.doesNotMatch(map.attribution, /CC0/i);
  const readme = readFileSync(new URL("../../registry/cities/pompeii/README.md", import.meta.url), "utf8");
  assert.match(readme, /P-LOD.*CC BY/i);
  assert.doesNotMatch(readme, /CC0/i);
  const sources = readFileSync(new URL("../../../docs/cities/pompeii/sources.md", import.meta.url), "utf8");
  assert.match(sources, /CC BY/i);
  assert.doesNotMatch(sources, /CC0/i);
});

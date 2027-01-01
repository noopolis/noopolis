import assert from "node:assert/strict";
import { test } from "vitest";
import { linenAt, type PlacedBed, type Triple } from "../layout/index.ts";
import type { NearBody } from "./library/pack.ts";
import { coverPatches, drape } from "./linen-cover.ts";
import { pillows, weights } from "./linen-pad.ts";
import { residentContacts } from "./sleep-contact-test-support.ts";

const beds: PlacedBed[] = [-1, 1].map(side => ({
  id: String(side), scale: 1, heading: 0, at: [0, 0, 0],
  cover: { id: "bed", width: 1.86, height: .31, offset: side * .37, length: 1.81, edge: side }
}));

interface Crossing { x: number; enter: boolean }

// Cast across the mattress. Keep separate intervals for the shirt, arms and hands:
// a single outer interval would count an arm held above a partner as an overlap.
function sections(points: Triple[], { index, solid }: NearBody) {
  const rays = new Map<number, Crossing[]>(), step = .006;
  for (let i = 0; i < solid; i += 3) {
    const a = points[index[i]!]!, b = points[index[i + 1]!]!, c = points[index[i + 2]!]!;
    const by = b[1] - a[1], bz = b[2] - a[2], cy = c[1] - a[1], cz = c[2] - a[2];
    const det = by * cz - cy * bz;
    if (Math.abs(det) < 1e-10) continue;
    const minY = Math.ceil(Math.min(a[1], b[1], c[1]) / step), maxY = Math.max(a[1], b[1], c[1]) / step;
    const minZ = Math.ceil(Math.min(a[2], b[2], c[2]) / step), maxZ = Math.max(a[2], b[2], c[2]) / step;
    for (let y = minY; y <= maxY; y++) for (let z = minZ; z <= maxZ; z++) {
      const dy = y * step - a[1], dz = z * step - a[2];
      const u = (dy * cz - dz * cy) / det, v = (dz * by - dy * bz) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const x = a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]);
      const key = y * 8192 + z;
      let ray = rays.get(key);
      if (!ray) rays.set(key, ray = []);
      ray.push({ x, enter: det > 0 });
    }
  }
  return rays;
}

function intervals(ray: Crossing[]) {
  ray.sort((a, b) => a.x - b.x);
  const spans: [number, number][] = [];
  for (let i = 1; i < ray.length; i++) {
    const a = ray[i - 1]!, b = ray[i]!;
    if (a.enter === ray[0]!.enter && a.enter !== b.enter) spans.push([a.x, b.x]);
  }
  return spans;
}

test("solid clothing, hands and heads clear the partner through the final reach on either side", async () => {
  const pose = await residentContacts(), metre = .709;
  for (const hold of ["spoon", "backs", "facing", "shoulder"] as const) {
    for (const behind of [-1, 1]) for (const delta of [-.12, .12]) for (const phase of [.90, .925, 1]) {
      const { readers, shapes } = pose(beds, metre, hold, phase, delta, behind);
      const pair = readers.map((read, i) => {
        const points: Triple[] = [];
        read((x, y, z) => points.push([x / metre, y / metre, (z - .064) / metre]), true);
        return sections(points, shapes[i]!);
      });
      let depth = 0, samples = 0;
      for (const [key, a] of pair[0]!) {
        const b = pair[1]!.get(key);
        if (!b) continue;
        samples++;
        const other = intervals(b);
        for (const [l, r] of intervals(a)) for (const [m, n] of other) {
          depth = Math.max(depth, Math.min(r, n) - Math.max(l, m));
        }
      }
      assert.ok(samples > 100 && depth < (phase === 1 ? .005 : .015),
        JSON.stringify({ hold, behind, delta, phase, depth, samples }));
    }
  }
}, 30000);

test("the folded edge follows the shoulder hold without standing up above the elbow", async () => {
  const pose = await residentContacts(), metre = .709;
  const { people, readers } = pose(beds, metre, "shoulder", 1, 0);
  const state = linenAt({ berths: beds, keeper: beds[0]!, habit: "make", start: 450, replace: 550 }, 60);
  const loads = weights(state, people, metre);
  const stride = coverPatches[0][0] + 1;
  let index = 0, lip = 0, peak = 0, slope = 0, lastY = 0, lastZ = 0, at = [0, 0];
  drape((x, y, z) => {
    const row = index++ % stride;
    if (row === 3) lip = Math.max(lip, y / metre);
    if (row >= 3 && row <= 9 && y / metre > peak) {
      peak = y / metre;
      at = [x, z];
    }
    if (row > 3 && row <= 9 && Math.abs(x) < .34 * metre) {
      slope = Math.max(slope, Math.abs((y - lastY) / (z - lastZ)));
    }
    lastY = y;
    lastZ = z;
  }, 1.86, state, loads, 0, true);
  let under = 0;
  for (const read of readers) read((x, y, z) => {
    if (Math.hypot(x - at[0]!, z - at[1]!) < .055 * metre) under = Math.max(under, y / metre);
  });
  assert.ok(lip < .545 && slope < 1.3 && peak - under < .085, JSON.stringify({ lip, peak, slope, under }));
});

test("a pillow compresses below the lower sleeve on either side", async () => {
  const pose = await residentContacts(), metre = .709;
  const { people } = pose(beds, metre, "facing", 1, 0);
  const state = linenAt({ berths: beds, keeper: beds[0]!, habit: "make", start: 450, replace: 550 }, 60);
  const loads = weights(state, people, metre);
  for (const p of loads) {
    const shoulder = p.body!.supports!.find(v => v.z < .3 && v.low < .05)!;
    let peak = -Infinity;
    pillows((x, y, z) => {
      if (Math.hypot(x / metre - shoulder.x, (z - .064) / metre - Math.min(.18, shoulder.z)) < .036) peak = Math.max(peak, y / metre);
    }, loads, 1.86, 0);
    assert.ok(peak >= 0 && peak < .055, JSON.stringify({ peak, shoulder }));
  }
});

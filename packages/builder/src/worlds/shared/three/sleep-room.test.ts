import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { BufferAttribute, Mesh, RawShaderMaterial, type Object3D, type WebGLRenderer } from "three";
import { bedMotion, linenAt, linenFrame, restSkeleton, sleeperMatrices, type OpenFlat, type PlacedBed } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import type { TrafficItem } from "./scene-input.ts";
import { FlatRoom } from "./flat-room.ts";
import { loadResidentBody } from "./library/index.ts";
import { loadPeopleFile } from "./library/files-node.ts";
import { readNear, type NearBody } from "./library/pack.ts";
import { Rows } from "./library/rows.ts";
import { mattressPatches } from "./linen-pad.ts";
import { coverPatches } from "./linen-cover.ts";
import { residentVertices } from "./sleep-contact-test-support.ts";
import { nightAt } from "./sleep-poses.ts";


vi.mock("./library/index.ts", async importOriginal => ({
  ...await importOriginal<typeof import("./library/index.ts")>(), loadResidentBody: vi.fn(),
}));
// The library bodies carry their own heads here. The pages of the heads and clothes made for these two have tests of their own.
vi.mock("./flat-body.ts", async original => ({ ...await original<object>(), residentClothes: vi.fn(async () => undefined) }));
vi.mock("./heads/index.ts", () => ({ RealHeads: class {
  ready = true;
  load() {}
  failed() { return false; }
  emit() {}
  dispose() {}
} }));

const metre = .4166666666666667 / .587431693989071;
const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const rest = restSkeleton("standing", measures);
const beds: PlacedBed[] = ["mara", "julian"].map((id, i) => {
  const edge = i ? 1 : -1;
  return { id, at: [0, .31, edge * .37], heading: 0, scale: 1,
    cover: { id: "mara", width: 1.86, height: .31, length: 1.81, offset: edge * .37, edge } };
});
const plan = { berths: beds, keeper: beds[0]!, habit: "make" as const, start: 450, replace: 550 };
const partners = new Map([["mara", "julian"], ["julian", "mara"]]);
const flat: OpenFlat = { beds: [linenAt(plan, 60)], near: true, lockdown: true,
  fixtures: [{ name: "cooker-60", at: [9, 0, 9], heading: 0, scale: [1, metre, 1] }] };

async function bedroom() {
  // Replace only picture loading. Keep the actual pose texture, row writer and packed skin.
  const bodies: { shape: NearBody; data: Int16Array; rows: Rows }[] = [];
  const files = new Map(await Promise.all(["jumper-white", "jumper-beige"].map(async name =>
    [name, await readNear((await loadPeopleFile(name))!)] as const)));
  vi.mocked(loadResidentBody).mockImplementation(async (file, uniforms) => {
    const shape = files.get(file)!;
    const material = new RawShaderMaterial({ uniforms: { ...uniforms, nearSpan: { value: shape.span } } });
    const rows = new Rows(shape.index.length, material);
    rows.geometry.setAttribute("position", new BufferAttribute(shape.places, 4, true));
    rows.geometry.setAttribute("joints", new BufferAttribute(shape.joints, 4));
    rows.geometry.setAttribute("weights", new BufferAttribute(shape.weights, 4, true));
    rows.geometry.setIndex(new BufferAttribute(shape.index, 1));
    bodies.push({ shape, rows, data: uniforms["motionMap"]!.value.image.data });
    return { rows, ready: () => true, dispose() { rows.geometry.dispose(); material.dispose(); } } as
      NonNullable<Awaited<ReturnType<typeof loadResidentBody>>>;
  });
  const room = new FlatRoom(), base = new RawShaderMaterial();
  room.update(flat, [], [], 0);
  room.emit([], base, {} as WebGLRenderer);
  await vi.waitFor(() => assert.ok(room.ready && bodies.length === 2));
  function draw(minute: number, time = 0) {
    flat.night = { seed: "home", minute, partners };
    flat.beds[0] = linenAt(plan, minute % 1440);
    const traffic = beds.map(b => ({ body: { id: b.id, bed: bedMotion(b.cover, b.id, minute % 1440, 0) } })) as unknown as BodyTraffic[];
    const poses = beds.map((b, i) => ({ roomLight: 4, at: b.at, turn: [1, 0], scale: 1,
      character: { id: b.id, character: "almagro/" + b.id, measures, rest, legs: .385, time, blink: true, talk: 0,
        pose: sleeperMatrices({ rest, measures }, traffic[i]!.body!.bed!, 1, time) } })) as unknown as TrafficItem[];
    const objects: Object3D[] = [];
    room.update(flat, traffic, poses, time);
    room.emit(objects, base);
    return objects as Mesh[];
  }
  return { bodies, draw, dispose() { room.dispose(); base.dispose(); vi.restoreAllMocks(); } };
}

function surface(mesh: Mesh, start: number) {
  const pos = mesh.geometry.getAttribute("position"), index = mesh.geometry.index!;
  // Index the emitted triangles so that strands between stitches are checked too.
  const bins = new Map<number, ((x: number, z: number) => number)[]>();
  const bucket = (v: number) => Math.floor(v / .025);
  for (let i = start; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const x = pos.getX(a), z = pos.getZ(a), y = pos.getY(a);
    const dx = pos.getX(b) - x, dz = pos.getZ(b) - z, ex = pos.getX(c) - x, ez = pos.getZ(c) - z;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-10) continue;
    const height = (u: number, v: number) => {
      const l = ((u - x) * ez - (v - z) * ex) / det;
      const r = (dx * (v - z) - dz * (u - x)) / det;
      return l < 0 || r < 0 || l + r > 1 ? -Infinity : y + l * (pos.getY(b) - y) + r * (pos.getY(c) - y);
    };
    for (let j = bucket(x + Math.min(0, dx, ex)); j <= bucket(x + Math.max(0, dx, ex)); j++) {
      for (let k = bucket(z + Math.min(0, dz, ez)); k <= bucket(z + Math.max(0, dz, ez)); k++) {
        const key = j * 256 + k;
        let bin = bins.get(key);
        if (!bin) bins.set(key, bin = []);
        bin.push(height);
      }
    }
  }
  return (x: number, z: number) => {
    let high = -Infinity;
    for (const height of bins.get(bucket(x) * 256 + bucket(z)) ?? []) high = Math.max(high, height(x, z));
    return high;
  };
}


test("the occupied room clears both complete heads, including the moving hair at the nape", async () => {
  const b = await bedroom();
  try {
    const frame = linenFrame(plan.keeper);
    const start = 6 * mattressPatches[0][0] * mattressPatches[0][1];
    const visits = [1410, 1440, 1500, 1530, 1560, 1576, 1577 - 2 / 12, 1577 - 1 / 12, 1577, 1577 + 1 / 12, 1578, 1620, 1815, 3090];
    for (const minute of visits) {
      const parts = b.draw(minute);
      const pad = parts.at(-2)!, sheet = parts.at(-1)!;
      const pillow = surface(pad, start), blanket = surface(sheet, 0);
      const pos = sheet.geometry.getAttribute("position");
      // The underside must stay below the sloping top, even beside a high elbow.
      for (let i = 0; i < pos.count; i += coverPatches[0][0] + 1) {
        const edge = i + 3;
        const t = (pos.getZ(i) - pos.getZ(edge)) / (pos.getZ(edge + 1) - pos.getZ(edge));
        const top = pos.getY(edge) + t * (pos.getY(edge + 1) - pos.getY(edge));
        assert.ok(pos.getY(i) < top, JSON.stringify({ minute, edge, top, under: pos.getY(i) }));
      }
      const turn = nightAt("home", "mara", minute, -1, "julian").phase < 1;
      const limit = turn ? .015 : .005;
      const points: number[][] = [];
      for (const { shape, data, rows } of b.bodies) {
        const at = rows.geometry.getAttribute("personAt");
        const x0 = at.getZ(0) - frame.origin[2], z0 = frame.origin[0] - at.getX(0) - .064;
        const y0 = at.getY(0) - frame.origin[1];
        let count = 0, depth = 0, above = 0;
        const cloth: number[][] = [];
        residentVertices(shape, data, at.getW(0), 1)((u, y, v) => {
          const x = x0 + u, z = z0 + v, h = y0 + y;
          const below = (pillow(x, z) - h) / metre;
          if (Number.isFinite(below)) count++;
          depth = Math.max(depth, below);
          const through = (h - blanket(x, z)) / metre;
          if (Number.isFinite(through)) above = Math.max(above, through);
          if (minute === 1815) cloth.push([x, h, z]);
          if (z < .65) points.push([x, h, z]);
        }, true);
        if (cloth.length) checkTrousers(shape, cloth, blanket);
        assert.ok(count > 100 && depth < limit && above < limit, JSON.stringify({ minute, count, depth, above }));
      }
      if ([1500, 1620, 3090].includes(minute)) checkFold(sheet, points, minute);
    }
  } finally { b.dispose(); }
}, 30000);

function checkFold(sheet: Mesh, points: number[][], minute: number) {
  const pos = sheet.geometry.getAttribute("position");
  const stride = coverPatches[0][0] + 1;
  let gap = 0, samples = 0;
  for (let i = 3; i < pos.count; i += stride) {
    const x = pos.getX(i), z = pos.getZ(i);
    let top = -Infinity;
    for (const p of points) {
      if ((p[0]! - x) ** 2 + (p[2]! - z) ** 2 < (.045 * metre) ** 2) top = Math.max(top, p[1]!);
    }
    if (top > .35 * metre) {
      gap += Math.max(0, pos.getY(i) - top) / metre;
      samples++;
    }
  }
  assert.ok(samples > 4 && gap / samples < .05, JSON.stringify({ minute, samples, gap: gap / samples }));
}

// Long trouser faces can cut through a valley in the cover even when all
// three corners stay beneath it. Sample the fabric across both upper thighs.
function checkTrousers(shape: NearBody, vertices: number[][], cover: (x: number, z: number) => number) {
  let highest = -Infinity;
  for (let i = 0; i < shape.index.length; i += 3) {
    const ia = shape.index[i]!, ib = shape.index[i + 1]!, ic = shape.index[i + 2]!;
    if (![ia, ib, ic].some(index => [59, 62].includes(shape.joints[4 * index]! & 127))) continue;
    const a = vertices[ia]!, b = vertices[ib]!, c = vertices[ic]!;
    for (let j = 0; j <= 8; j++) for (let k = 0; k <= 8 - j; k++) {
      const at = (axis: number) => (a[axis]! * (8 - j - k) + b[axis]! * j + c[axis]! * k) / 8;
      highest = Math.max(highest, (at(1) - cover(at(0), at(2))) / metre);
    }
  }
  assert.ok(Number.isFinite(highest) && highest < 0, "upper thigh above the cover by " + highest);
}

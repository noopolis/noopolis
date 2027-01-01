import { statSync } from "node:fs";
import { join } from "node:path";
import { CompressedTexture, type RawShaderMaterial } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadPeopleFile } from "./files-node.ts";
import { NearPeople } from "./near.ts";
import { BONES, FRAMES_ACROSS, MOTION_WIDTH, readNear, readPeople, type PeopleData } from "./pack.ts";

const FINGER_GROUPS = [
  [11, 12, 13, 14], [15, 16, 17, 18], [19, 20, 21, 22], [23, 24, 25, 26], [27, 28, 29],
  [35, 36, 37, 38], [39, 40, 41, 42], [43, 44, 45, 46], [47, 48, 49, 50], [51, 52, 53],
];
const fingerOf = new Map<number, number>(FINGER_GROUPS.flatMap((g, i) => g.map((j) => [j, i] as const)));

const unfoldOct = (ex: number, ey: number): [number, number, number] => {
  let x = ex, y = ey;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) { const ox = x, oy = y; x = (1 - Math.abs(oy)) * (ox < 0 ? -1 : 1); y = (1 - Math.abs(ox)) * (oy < 0 ? -1 : 1); }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

const boneTransform = (motion: Int16Array, frame: number, j: number): { q: [number, number, number, number]; t: [number, number, number] } => {
  const base = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + (frame % FRAMES_ACROSS) * BONES * 8 + j * 8;
  const qx = motion[base]! / 32767, qy = motion[base + 1]! / 32767, qz = motion[base + 2]! / 32767, qw = motion[base + 3]! / 32767;
  const ql = Math.hypot(qx, qy, qz, qw) || 1;
  const s = 4 / 32767;
  return { q: [qx / ql, qy / ql, qz / ql, qw / ql], t: [motion[base + 4]! * s, motion[base + 5]! * s, motion[base + 6]! * s] };
};

const skinPoint = (motion: Int16Array, frame: number, p: readonly [number, number, number], j: readonly number[], w: readonly number[]): [number, number, number] => {
  let rx = 0, ry = 0, rz = 0;
  for (let k = 0; k < 4; k++) {
    const wk = w[k]! / 255;
    if (wk <= 0) continue;
    const { q: [qx, qy, qz, qw], t: [tx, ty, tz] } = boneTransform(motion, frame, j[k]! & 127);
    const cx = qy * p[2] - qz * p[1] + qw * p[0], cy = qz * p[0] - qx * p[2] + qw * p[1], cz = qx * p[1] - qy * p[0] + qw * p[2];
    const ox = p[0] + 2 * (qy * cz - qz * cy) + tx;
    const oy = p[1] + 2 * (qz * cx - qx * cz) + ty;
    const oz = p[2] + 2 * (qx * cy - qy * cx) + tz;
    rx += ox * wk; ry += oy * wk; rz += oz * wk;
  }
  return [rx, ry, rz];
};

function widestSeamGapMm(
  pos: Float32Array, nrm: Float32Array, jnt: Uint8Array, wgt: Uint8Array, tris: Uint32Array,
  motion: Int16Array, frames: readonly number[],
): number {
  const n = pos.length / 3;
  const edgeCount = new Map<number, number>();
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i]!, b = tris[i + 1]!, c = tris[i + 2]!;
    parent[find(b)] = find(a); parent[find(c)] = find(a);
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const k = u < v ? u * n + v : v * n + u;
      edgeCount.set(k, (edgeCount.get(k) ?? 0) + 1);
    }
  }
  const bset = new Set<number>();
  for (const [k, cnt] of edgeCount) if (cnt === 1) { bset.add(Math.floor(k / n)); bset.add(k % n); }
  const bverts = [...bset];
  const cell = 0.003;
  const grid = new Map<string, number[]>();
  const key = (ix: number, iy: number, iz: number) => `${ix},${iy},${iz}`;
  for (const v of bverts) {
    const ix = Math.floor(pos[v * 3]! / cell), iy = Math.floor(pos[v * 3 + 1]! / cell), iz = Math.floor(pos[v * 3 + 2]! / cell);
    const k = key(ix, iy, iz);
    const bucket = grid.get(k);
    if (bucket) bucket.push(v); else grid.set(k, [v]);
  }
  const pairs: Array<[number, number, number]> = [];
  for (const a of bverts) {
    const ax = pos[a * 3]!, ay = pos[a * 3 + 1]!, az = pos[a * 3 + 2]!;
    const ix = Math.floor(ax / cell), iy = Math.floor(ay / cell), iz = Math.floor(az / cell);
    const ca = find(a);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const bucket = grid.get(key(ix + dx, iy + dy, iz + dz));
      if (!bucket) continue;
      for (const b of bucket) {
        if (b <= a) continue;
        const d0 = Math.hypot(ax - pos[b * 3]!, ay - pos[b * 3 + 1]!, az - pos[b * 3 + 2]!);
        if (d0 > cell) continue;
        if (ca === find(b) && d0 >= 0.0005) continue;
        let same = true;
        for (let k = 0; k < 4; k++) if ((jnt[a * 4 + k]! & 127) !== (jnt[b * 4 + k]! & 127) || wgt[a * 4 + k] !== wgt[b * 4 + k]) { same = false; break; }
        if (same) continue;
        const nd = nrm[a * 3]! * nrm[b * 3]! + nrm[a * 3 + 1]! * nrm[b * 3 + 1]! + nrm[a * 3 + 2]! * nrm[b * 3 + 2]!;
        if (nd <= 0.3 && d0 > 0.0012) continue;
        let ba = 0, bb = 0;
        for (let k = 1; k < 4; k++) { if (wgt[a * 4 + k]! > wgt[a * 4 + ba]!) ba = k; if (wgt[b * 4 + k]! > wgt[b * 4 + bb]!) bb = k; }
        const fa = fingerOf.get(jnt[a * 4 + ba]! & 127), fb = fingerOf.get(jnt[b * 4 + bb]! & 127);
        if (fa !== undefined && fb !== undefined && fa !== fb) continue;
        pairs.push([a, b, d0]);
      }
    }
  }
  if (pairs.length === 0) return 0;
  let worst = 0;
  for (const frame of frames) {
    for (const [a, b, d0] of pairs) {
      const pa = skinPoint(motion, frame, [pos[a * 3]!, pos[a * 3 + 1]!, pos[a * 3 + 2]!],
        [jnt[a * 4]!, jnt[a * 4 + 1]!, jnt[a * 4 + 2]!, jnt[a * 4 + 3]!],
        [wgt[a * 4]!, wgt[a * 4 + 1]!, wgt[a * 4 + 2]!, wgt[a * 4 + 3]!]);
      const pb = skinPoint(motion, frame, [pos[b * 3]!, pos[b * 3 + 1]!, pos[b * 3 + 2]!],
        [jnt[b * 4]!, jnt[b * 4 + 1]!, jnt[b * 4 + 2]!, jnt[b * 4 + 3]!],
        [wgt[b * 4]!, wgt[b * 4 + 1]!, wgt[b * 4 + 2]!, wgt[b * 4 + 3]!]);
      const gap = Math.max(0, Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]) - d0) * 1000;
      if (gap > worst) worst = gap;
    }
  }
  return worst;
}

describe("near cloth quality, per-pack smoothing, props and seam weights", () => {
  const folder = join(import.meta.dirname, "files");
  let data: PeopleData, romans: PeopleData;
  beforeAll(async () => {
    data = await readPeople((await loadPeopleFile("people"))!);
    romans = await readPeople((await loadPeopleFile("romans"))!);
  });

  it("packs every modern near body as UASTC within wire and GPU budgets", async () => {
    let totalBytes = 0;
    for (const { id } of data.persons) {
      const size = statSync(join(folder, `${id}.bin`)).size;
      expect(size, `${id} exceeds 800 KB cap`).toBeLessThan(800_000);
      totalBytes += size;
      const body = await readNear((await loadPeopleFile(id))!);
      const pv = new DataView(body.picture.buffer, body.picture.byteOffset);
      const dfd = pv.getUint32(48, true);
      expect(pv.getUint32(44, true), `${id} picture supercompression must be Zstd`).toBe(2);
      expect(body.picture[dfd + 12], `${id} picture colorModel must be UASTC (166)`).toBe(166);
      expect(pv.getUint32(40, true), `${id} picture must be mipmapped`).toBeGreaterThanOrEqual(8);
      expect(body.picture.byteLength, `${id} UASTC picture payload fell below quality floor`).toBeGreaterThanOrEqual(280_000);
      expect([pv.getUint32(20, true), pv.getUint32(24, true)], id).toEqual([1408, 896]);
      expect(body.clean, id).toBe(true);
      const fv = new DataView(body.folds.buffer, body.folds.byteOffset);
      expect(fv.getUint32(12), `${id} folds must be VP8`).toBe(0x56503820);
      const fw = fv.getUint16(26, true) & 0x3fff, fh = fv.getUint16(28, true) & 0x3fff;
      expect([fw, fh], id).toEqual([1760, 560]);
      const zv = new DataView(body.zones.buffer, body.zones.byteOffset);
      const zw = zv.getUint32(20, true), zh = zv.getUint32(24, true);
      const gpuMb = (1408 * 896 + fw * fh + zw * zh) * 4 / 3 / 1e6;
      expect(gpuMb, `${id} GPU memory must not exceed main (3.96 MB)`).toBeLessThanOrEqual(3.96);
    }
    const avgKb = totalBytes / data.persons.length / 1024;
    expect(avgKb, "39-body average must stay within +150 KB of 476 KB baseline").toBeLessThanOrEqual(626);
  });

  it("sets clothSmooth per pack in NearPeople: 0 for UASTC modern packs, 1 for legacy ETC1S packs", async () => {
    vi.stubGlobal("createImageBitmap", async (blob: Blob) => {
      const v = new DataView(await blob.arrayBuffer());
      return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff, close() {} };
    });
    try {
      const reader = { dispose() {}, async open(bytes: Uint8Array): Promise<CompressedTexture> {
        const v = new DataView(bytes.buffer, bytes.byteOffset), w = v.getUint32(20, true), h = v.getUint32(24, true);
        return new CompressedTexture([{ data: new Uint8Array(Math.ceil(w * h * 4 / 3)), width: w, height: h }], w, h);
      } };
      const near = new NearPeople({ value: null }, { sunLightMatrix: { value: null } }, async () => {}, reader, data.joints);
      const view = { right: [1, 0, 0], down: [0, -1, 0], front: [0, 0, 1], scale: 10, ox: 0, oy: 0, w: 1280, h: 720 } as never;
      const fig = { id: "t.1", x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: .42, act: "stand", stride: 0, room: 0 } as never;
      const shown = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };
      const loadId = async (person: PeopleData["persons"][number]) => {
        for (let i = 0; i < 200 && !near.bodies.get(person.id)?.ready(); i++) {
          near.begin(view);
          near.add(fig, { person, inks: [0, 0, 0, 0], carry: "none", size: 1, offset: 0 }, 1, shown, shown, 0);
          near.emit([], null);
          await new Promise((r) => setTimeout(r, 5));
        }
        const b = near.bodies.get(person.id)!;
        const mat = (b.rows.mesh.material as RawShaderMaterial[])[0]!;
        return mat.uniforms["clothSmooth"]!.value as number;
      };
      expect(await loadId(data.persons.find((p) => p.id === "delegate-1")!)).toBe(0);
      expect(await loadId(romans.persons.find((p) => p.id === "roman-belted-1")!)).toBe(1);
      near.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps seam weight gaps <= 2 mm on all modern near bodies and <= 5 mm on all middle and far bodies over all motions", async () => {
    const [plo, preach] = data.span;
    for (const p of data.persons) {
      const fset = new Set<number>();
      for (const [first, count] of Object.values(p.clips)) for (let f = first; f < first + count; f++) fset.add(f);
      const frames = [...fset];
      const body = await readNear((await loadPeopleFile(p.id))!);
      const nc = body.uv.length / 2, [lo, reach] = body.span;
      const pos = new Float32Array(nc * 3), nrm = new Float32Array(nc * 3);
      for (let i = 0; i < nc; i++) {
        pos[i * 3] = body.places[i * 4]! / 65535 * reach + lo;
        pos[i * 3 + 1] = body.places[i * 4 + 1]! / 65535 * reach + lo;
        pos[i * 3 + 2] = body.places[i * 4 + 2]! / 65535 * reach + lo;
        const [nx, ny, nz] = unfoldOct(body.normals[i * 4]! / 127, body.normals[i * 4 + 1]! / 127);
        nrm[i * 3] = nx; nrm[i * 3 + 1] = ny; nrm[i * 3 + 2] = nz;
      }
      const gapNear = widestSeamGapMm(pos, nrm, body.joints, body.weights, new Uint32Array(body.index.subarray(0, body.solid)), data.motion, frames);
      expect(gapNear, `${p.id} near seam gap`).toBeLessThanOrEqual(2.0);

      // Middle (level 0) and far (levels 1..3) bodies in people.bin
      for (let lv = 0; lv < p.levels.length; lv++) {
        const [first, count] = p.levels[lv]!;
        const uniq = new Map<string, number>();
        const uPos: number[] = [], uNrm: number[] = [], uJ: number[] = [], uW: number[] = [];
        const ltris = new Uint32Array(count);
        for (let i = 0; i < count; i++) {
          const a = (first + i) * 8;
          const w0 = data.shape[a]!, w1 = data.shape[a + 1]!, w3 = data.shape[a + 3]!, w4 = data.shape[a + 4]!;
          const k = `${w0},${w1},${w3},${w4}`;
          let vi = uniq.get(k);
          if (vi === undefined) {
            vi = uniq.size; uniq.set(k, vi);
            uPos.push((w0 & 65535) / 65535 * preach + plo, (w0 >>> 16) / 65535 * preach + plo, (w1 & 65535) / 65535 * preach + plo);
            const [nx, ny, nz] = unfoldOct(((w1 << 8) >> 24) / 127, (w1 >> 24) / 127);
            uNrm.push(nx, ny, nz);
            uJ.push(w3 & 127, (w3 >>> 8) & 127, (w3 >>> 16) & 127, (w3 >>> 24) & 127);
            uW.push(w4 & 255, (w4 >>> 8) & 255, (w4 >>> 16) & 255, (w4 >>> 24) & 255);
          }
          ltris[i] = vi;
        }
        const gapLod = widestSeamGapMm(new Float32Array(uPos), new Float32Array(uNrm), new Uint8Array(uJ), new Uint8Array(uW), ltris, data.motion, frames);
        expect(gapLod, `${p.id} L${lv} seam gap`).toBeLessThanOrEqual(5.0);
      }
    }
  });

  it("paints carried cane as dark brown wood and keeps backpack and props free of skin or cloth dye", () => {
    for (const [ti, [first, count]] of data.things.entries()) {
      for (let i = 0; i < count; i++) {
        const a = (first + i) * 8;
        const paint = data.shape[a + 5]!, zones = data.shape[a + 6]!, flag = data.shape[a + 7]!;
        expect(flag, `thing ${ti} uses vertex paint`).toBeGreaterThan(0);
        expect(zones, `thing ${ti} has zero skin/cloth dye zones`).toBe(0);
        if (ti === 5) { // walking cane: dark brown wood
          const r = paint & 255, g = (paint >>> 8) & 255, b = (paint >>> 16) & 255;
          expect(r).toBeLessThanOrEqual(96);
          expect(r).toBeGreaterThan(g);
          expect(g).toBeGreaterThan(b);
          expect(r - b).toBeLessThanOrEqual(55);
        }
      }
    }
  });
});

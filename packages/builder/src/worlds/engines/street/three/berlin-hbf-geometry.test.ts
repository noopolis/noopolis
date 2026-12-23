import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { compileProject, parseProjectWorld, validateSociety } from "@noopolis/model";
import { Matrix4, Quaternion, Vector3 } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { HBF_TRACKS, hauptbahnhofRailSettle, hbfRailHeight, hbfTrackOffset, hbfTrackPoint } from "../layout/berlin-hbf-tracks.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { passingTrains } from "../layout/city-map-trains.ts";
import { hauptbahnhofCrowdPoses } from "../view/berlin-hbf-crowd.ts";
import { HBF_MODEL_DECK } from "./berlin-hbf-platforms.ts";

interface Tri {
  readonly group: string;
  readonly mat: string;
  readonly ax: number; readonly ay: number; readonly az: number;
  readonly bx: number; readonly by: number; readonly bz: number;
  readonly cx: number; readonly cy: number; readonly cz: number;
  readonly minX: number; readonly maxX: number;
  readonly minY: number; readonly maxY: number;
  readonly minZ: number; readonly maxZ: number;
  readonly nz: number;
}

const LANDMARKS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../shared/three/landmarks");

interface GltfJson {
  scenes?: { nodes?: number[] }[];
  nodes?: { name?: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes?: { name?: string; primitives: { attributes: Record<string, number>; indices?: number; material?: number }[] }[];
  materials?: { name?: string }[];
  accessors?: { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string }[];
  bufferViews?: { byteOffset?: number; byteLength: number; byteStride?: number; extensions?: { EXT_meshopt_compression?: { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } }[];
}

function nodeLocalMatrix(n: NonNullable<GltfJson["nodes"]>[number]): Matrix4 {
  const m = new Matrix4();
  if (n.matrix) return m.fromArray(n.matrix);
  const t = n.translation ?? [0, 0, 0];
  const r = n.rotation ?? [0, 0, 0, 1];
  const s = n.scale ?? [1, 1, 1];
  return m.compose(new Vector3(t[0], t[1], t[2]), new Quaternion(r[0], r[1], r[2], r[3]), new Vector3(s[0], s[1], s[2]));
}

async function loadGlbTriangles(fileName: string): Promise<{ tris: Tri[]; matNames: string[] }> {
  await MeshoptDecoder.ready;
  const raw = await readFile(path.join(LANDMARKS_DIR, fileName));
  const jsonLen = raw.readUInt32LE(12);
  const gltf = JSON.parse(raw.subarray(20, 20 + jsonLen).toString("utf8")) as GltfJson;
  const binOff = 20 + jsonLen + 8;
  const bin = new Uint8Array(raw.buffer, raw.byteOffset + binOff, raw.byteLength - binOff);

  const bvCache = new Map<number, Uint8Array>();
  const getView = (idx: number): Uint8Array => {
    const hit = bvCache.get(idx);
    if (hit) return hit;
    const bv = gltf.bufferViews![idx]!;
    const ext = bv.extensions?.EXT_meshopt_compression;
    let data: Uint8Array;
    if (ext) {
      const src = bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
      data = new Uint8Array(ext.count * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(data, ext.count, ext.byteStride, src, ext.mode, ext.filter);
    } else {
      data = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    }
    bvCache.set(idx, data);
    return data;
  };

  const readFloat3 = (accIdx: number): Float32Array => {
    const acc = gltf.accessors![accIdx]!;
    const bv = gltf.bufferViews![acc.bufferView!]!;
    const view = getView(acc.bufferView!);
    const stride = bv.byteStride || 12;
    const base = acc.byteOffset ?? 0;
    const dv = new DataView(view.buffer, view.byteOffset, view.byteLength);
    const out = new Float32Array(acc.count * 3);
    for (let i = 0; i < acc.count; i++) {
      const o = base + i * stride;
      out[i * 3] = dv.getFloat32(o, true);
      out[i * 3 + 1] = dv.getFloat32(o + 4, true);
      out[i * 3 + 2] = dv.getFloat32(o + 8, true);
    }
    return out;
  };

  const readIndices = (accIdx: number): Uint32Array => {
    const acc = gltf.accessors![accIdx]!;
    const view = getView(acc.bufferView!);
    const base = acc.byteOffset ?? 0;
    const dv = new DataView(view.buffer, view.byteOffset, view.byteLength);
    const out = new Uint32Array(acc.count);
    for (let i = 0; i < acc.count; i++) {
      out[i] = acc.componentType === 5125 ? dv.getUint32(base + i * 4, true)
        : acc.componentType === 5123 ? dv.getUint16(base + i * 2, true)
          : dv.getUint8(base + i);
    }
    return out;
  };

  const tris: Tri[] = [];
  const matSet = new Set<string>((gltf.materials ?? []).map((m) => m.name ?? ""));
  const va = new Vector3(), vb = new Vector3(), vc = new Vector3();
  const ab = new Vector3(), ac = new Vector3(), cr = new Vector3();

  const visit = (nodeIdx: number, parentMat: Matrix4, groupName: string) => {
    const node = gltf.nodes![nodeIdx]!;
    const mw = new Matrix4().multiplyMatrices(parentMat, nodeLocalMatrix(node));
    const gName = groupName || node.name || "";
    if (node.mesh !== undefined) {
      const mesh = gltf.meshes![node.mesh]!;
      for (const prim of mesh.primitives) {
        const matName = prim.material !== undefined ? (gltf.materials?.[prim.material]?.name ?? "") : "";
        if (matName.includes("__HbfLm") || matName.includes("__HbfUpperLm") || matName.includes("__HbfTiefLm") || matName.includes("__HbfEnv")) continue;
        const posIdx = prim.attributes["POSITION"];
        if (posIdx === undefined) continue;
        const pos = readFloat3(posIdx);
        const idx = prim.indices !== undefined ? readIndices(prim.indices) : null;
        const count = idx ? idx.length : pos.length / 3;
        for (let i = 0; i + 2 < count; i += 3) {
          const i0 = idx ? idx[i]! : i, i1 = idx ? idx[i + 1]! : i + 1, i2 = idx ? idx[i + 2]! : i + 2;
          va.set(pos[i0 * 3]!, pos[i0 * 3 + 1]!, pos[i0 * 3 + 2]!).applyMatrix4(mw);
          vb.set(pos[i1 * 3]!, pos[i1 * 3 + 1]!, pos[i1 * 3 + 2]!).applyMatrix4(mw);
          vc.set(pos[i2 * 3]!, pos[i2 * 3 + 1]!, pos[i2 * 3 + 2]!).applyMatrix4(mw);
          const ax = va.x, ay = va.z, az = va.y;
          const bx = vb.x, by = vb.z, bz = vb.y;
          const cx = vc.x, cy = vc.z, cz = vc.y;
          ab.set(bx - ax, by - ay, bz - az);
          ac.set(cx - ax, cy - ay, cz - az);
          cr.crossVectors(ab, ac);
          const len = cr.length() || 1;
          tris.push({
            group: gName, mat: matName,
            ax, ay, az, bx, by, bz, cx, cy, cz,
            minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx),
            minY: Math.min(ay, by, cy), maxY: Math.max(ay, by, cy),
            minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz),
            nz: Math.abs(cr.z) / len,
          });
        }
      }
    }
    for (const ch of node.children ?? []) visit(ch, mw, gName);
  };
  for (const rootIdx of gltf.scenes?.[0]?.nodes ?? []) visit(rootIdx, new Matrix4(), "");
  return { tris, matNames: [...matSet] };
}

function pointInTri2D(px: number, py: number, t: Tri): boolean {
  const d1 = (px - t.bx) * (t.ay - t.by) - (t.ax - t.bx) * (py - t.by);
  const d2 = (px - t.cx) * (t.by - t.cy) - (t.bx - t.cx) * (py - t.cy);
  const d3 = (px - t.ax) * (t.cy - t.ay) - (t.cx - t.ax) * (py - t.ay);
  return !((d1 < -1e-4 || d2 < -1e-4 || d3 < -1e-4) && (d1 > 1e-4 || d2 > 1e-4 || d3 > 1e-4));
}

/** Whether any part of a triangle lies in a box along the track: the triangle is cut at each side of the box in turn. */
function triIntersectsTrackBox(
  t: Tri, cx: number, cy: number, cz: number, ax: number, ay: number, halfAlong: number, halfAcross: number, hMin: number, hMax: number,
): boolean {
  if (t.maxZ < cz + hMin || t.minZ > cz + hMax) return false;
  const r = Math.hypot(halfAlong, halfAcross) + 0.2;
  if (t.maxX < cx - r || t.minX > cx + r || t.maxY < cy - r || t.minY > cy + r) return false;
  const inBox = (x: number, y: number, z: number): number[] => [((x - cx) * ax + (y - cy) * ay) / halfAlong,
    ((y - cy) * ax - (x - cx) * ay) / halfAcross, (2 * (z - cz) - hMin - hMax) / (hMax - hMin)];
  let part = [inBox(t.ax, t.ay, t.az), inBox(t.bx, t.by, t.bz), inBox(t.cx, t.cy, t.cz)];
  for (const axis of [0, 1, 2]) for (const side of [-1, 1]) {
    part = part.flatMap((p, i) => {
      const q = part[(i + 1) % part.length]!, dp = 1 - side * p[axis]!, dq = 1 - side * q[axis]!;
      const kept = dp > 1e-6 ? [p] : [];
      return dp > 1e-6 !== dq > 1e-6 ? [...kept, p.map((v, k) => v + (q[k]! - v) * dp / (dp - dq))] : kept;
    });
    if (part.length < 3) return false;
  }
  return true;
}

describe("Berlin Hauptbahnhof shipped GLB geometry, track clearance, walk grid and connectivity", () => {
  it("contains zero bake helper meshes, zero static boards/clocks/taxis, and 0 triangles inside 3.2 m x 4.6 m along every live track", async () => {
    const map = cityMap("berlin");
    const hbf = findHauptbahnhof(map)!;
    const f = hauptbahnhofFrame(hbf);
    const toLocal = (wx: number, wy: number, wz: number): readonly [number, number, number] => {
      const dx = (wx - f.centre[0]) * CITY_UNIT, dz = (wz - f.centre[1]) * CITY_UNIT;
      return [dx * f.ew[0] + dz * f.ew[1], dx * f.ns[0] + dz * f.ns[1], (wy - GROUND_Y) * CITY_UNIT];
    };

    const files = compileProject(validateSociety(berlinSociety()), liveSessionFiles);
    const world = parseProjectWorld(files, "preview/Simfile").world as { services?: Record<string, { stops: { path: number[][] }[] }> };
    // Trains run on the model's own tracks: each point of a mapped path is drawn where the model has that track.
    const settle = hauptbahnhofRailSettle(map)!;
    const trackSegs: { name: string; a: readonly [number, number, number]; b: readonly [number, number, number] }[] = [];
    const addPath = (name: string, from: readonly number[], to: readonly number[]): void => {
      const steps = Math.max(1, Math.ceil(Math.hypot(to[0]! - from[0]!, to[2]! - from[2]!) * CITY_UNIT / 1.5));
      const at = (k: number): readonly [number, number, number] => {
        const [x, y, z] = settle(from.map((v, i) => v + (to[i]! - v) * k / steps));
        return toLocal(x!, y!, z!);
      };
      for (let k = 0; k < steps; k++) trackSegs.push({ name, a: at(k), b: at(k + 1) });
    };
    for (const id of ["line-s3", "line-s5", "line-s7", "line-s9"]) {
      const svc = world.services?.[id];
      if (!svc) continue;
      for (const stop of svc.stops) {
        for (let i = 0; i + 1 < stop.path.length; i++) {
          const p0 = stop.path[i]!, p1 = stop.path[i + 1]!;
          addPath(id, p0.slice(1, 4), p1.slice(1, 4));
        }
      }
    }
    for (const tr of passingTrains(map)) {
      for (const leg of tr.path.legs) {
        addPath(tr.id, leg.from, leg.to);
      }
    }

    // A long train stands and runs beyond its path, so each track is checked over the whole deck.
    for (const name of HBF_TRACKS) for (let a = HBF_MODEL_DECK.west; a < HBF_MODEL_DECK.east; a += 1.5) {
      const at = (x: number): readonly [number, number, number] => [...hbfTrackPoint(x, hbfTrackOffset(name, x)), hbfRailHeight(x)];
      trackSegs.push({ name: `track ${name}`, a: at(a), b: at(a + 1.5) });
    }

    for (const glbName of ["berlin-hbf-near.glb", "berlin-hbf-phone.glb"]) {
      const { tris, matNames } = await loadGlbTriangles(glbName);
      // 1. No bake helper walls, static clocks, static master boards, or baked plaza cars in shipped GLBs
      for (const forbidden of ["daylightglass", "daylightframe", "departureboard", "clockface", "plaza_car"]) {
        assert.equal(
          matNames.some((n) => n.toLowerCase().replace(/[^a-z]/g, "").includes(forbidden.replace(/[^a-z]/g, ""))),
          false,
          `${glbName} must not contain ${forbidden}`,
        );
      }

      // 2. Live track envelope up to 4.6 m above the rail: 3.2 m wide above the platforms, and up to their edges below
      const aboveTris = tris.filter((t) => t.group !== "Hbf_Tiefbahnhof" && t.maxZ > 9.9 && t.minZ < 15.2);
      let hits = 0;
      const samples: string[] = [];
      for (const seg of trackSegs) {
        if (Math.min(seg.a[0], seg.b[0]) > HBF_MODEL_DECK.east || Math.max(seg.a[0], seg.b[0]) < HBF_MODEL_DECK.west) continue;
        if (Math.min(Math.abs(seg.a[1]), Math.abs(seg.b[1])) > 90) continue;
        const dx = seg.b[0] - seg.a[0], dy = seg.b[1] - seg.a[1];
        const len = Math.hypot(dx, dy);
        if (len < 0.05) continue;
        const ux = dx / len, uy = dy / len;
        const steps = Math.max(1, Math.ceil(len / 1.5));
        // Only the triangles beside this segment can stand in its envelope.
        const [x0, x1] = [Math.min(seg.a[0], seg.b[0]) - 3, Math.max(seg.a[0], seg.b[0]) + 3];
        const [y0, y1] = [Math.min(seg.a[1], seg.b[1]) - 3, Math.max(seg.a[1], seg.b[1]) + 3];
        const beside = aboveTris.filter((t) => t.maxX >= x0 && t.minX <= x1 && t.maxY >= y0 && t.minY <= y1);
        for (let k = 0; k <= steps; k++) {
          const u = k / steps;
          const cx = seg.a[0] + dx * u, cy = seg.a[1] + dy * u, cz = seg.a[2] + (seg.b[2] - seg.a[2]) * u;
          if (cx > HBF_MODEL_DECK.east || cx < HBF_MODEL_DECK.west) continue;
          for (const t of beside) {
            if (triIntersectsTrackBox(t, cx, cy, cz, ux, uy, 0.9, 1.60, 1.00, 4.60) || triIntersectsTrackBox(t, cx, cy, cz, ux, uy, 0.9, 1.40, 0.20, 1.00)) {
              hits++;
              if (samples.length < 8) samples.push(`${glbName} ${seg.name} @(${cx.toFixed(1)},${cy.toFixed(1)},${cz.toFixed(1)}) hit ${t.group}/${t.mat} z=[${t.minZ.toFixed(2)},${t.maxZ.toFixed(2)}]`);
            }
          }
        }
      }
      assert.equal(hits, 0, `Live track 3.2 m x 4.6 m clearance violated (${hits} hits): ${samples.join(" ; ")}`);
    }
  }, 60_000);

  it("places every commuter and walking path strictly on free 0.25 m walk-grid cells and connects south door to every platform", async () => {
    const map = cityMap("berlin");
    const hbf = findHauptbahnhof(map)!;
    const f = hauptbahnhofFrame(hbf);
    const { tris } = await loadGlbTriangles("berlin-hbf-near.glb");
    const aboveTris = tris.filter((t) => t.group !== "Hbf_Tiefbahnhof");
    const tiefTris = tris.filter((t) => t.group === "Hbf_Tiefbahnhof");

    const makeLevelGrid = (list: Tri[], z: number) => {
      const cell = 2.0;
      const floorBins = new Map<string, Tri[]>();
      const obsBins = new Map<string, Tri[]>();
      const put = (bins: Map<string, Tri[]>, t: Tri, pad: number) => {
        const x0 = Math.floor((t.minX - pad) / cell), x1 = Math.floor((t.maxX + pad) / cell);
        const y0 = Math.floor((t.minY - pad) / cell), y1 = Math.floor((t.maxY + pad) / cell);
        for (let ix = x0; ix <= x1; ix++) {
          for (let iy = y0; iy <= y1; iy++) {
            const k = `${ix},${iy}`;
            let arr = bins.get(k);
            if (!arr) { arr = []; bins.set(k, arr); }
            arr.push(t);
          }
        }
      };
      for (const t of list) {
        if (t.nz >= 0.7 && t.minZ <= z + 0.28 && t.maxZ >= z - 0.28) put(floorBins, t, 0.05);
        if (t.maxZ >= z + 0.18 && t.minZ <= z + 2.15 && !(t.nz > 0.85 && (t.maxZ < z + 0.25 || t.minZ > z + 2.05))) {
          put(obsBins, t, 0.40);
        }
      }
      const hasFloor = (x: number, y: number): boolean => {
        const arr = floorBins.get(`${Math.floor(x / cell)},${Math.floor(y / cell)}`);
        if (!arr) return false;
        for (const t of arr) {
          if (x >= t.minX - 0.02 && x <= t.maxX + 0.02 && y >= t.minY - 0.02 && y <= t.maxY + 0.02 && pointInTri2D(x, y, t)) return true;
        }
        return false;
      };
      const isFree = (x: number, y: number): boolean => {
        if (!hasFloor(x, y)) return false;
        for (const [dx, dy] of [[0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]] as const) {
          if (!hasFloor(x + dx, y + dy)) return false;
        }
        const arr = obsBins.get(`${Math.floor(x / cell)},${Math.floor(y / cell)}`);
        if (!arr) return true;
        for (const t of arr) {
          if (x + 0.35 < t.minX || x - 0.35 > t.maxX || y + 0.35 < t.minY || y - 0.35 > t.maxY) continue;
          if (pointInTri2D(x, y, t)) return false;
          const dx = Math.max(t.minX - x, 0, x - t.maxX), dy = Math.max(t.minY - y, 0, y - t.maxY);
          if (Math.hypot(dx, dy) < 0.35) return false;
        }
        return true;
      };
      return { hasFloor, isFree };
    };

    const egGrid = makeLevelGrid(aboveTris, 0.28);
    const ogGrid = makeLevelGrid(aboveTris, 4.65);
    const upAGrid = makeLevelGrid(aboveTris, 10.96);
    const upBCGrid = makeLevelGrid(aboveTris, 10.76);
    const tiefGrid = makeLevelGrid(tiefTris, 0.80);

    const toLocal = (wx: number, wy: number, wz: number): readonly [number, number, number] => {
      const dx = (wx - f.centre[0]) * CITY_UNIT, dz = (wz - f.centre[1]) * CITY_UNIT;
      return [dx * f.ew[0] + dz * f.ew[1], dx * f.ns[0] + dz * f.ns[1], (wy - GROUND_Y) * CITY_UNIT];
    };

    const bad: string[] = [];
    for (const underground of [false, true]) {
      for (let step = 0; step < 10; step++) {
        const poses = hauptbahnhofCrowdPoses("berlin", map, underground ? "hauptbahnhof" : null, underground ? 0 : null, step * 18, 5, 1, "detailed");
        for (const p of poses) {
          if (p.posture === "seated" || !p.at) continue;
          const [wx = 0, wy = 0, wz = 0] = p.at;
          const [sx, sy, sz] = toLocal(wx, wy, wz);
          const onEscalator = !underground && ((sz > 0.45 && sz < 4.45) || sz < 0.0);
          if (onEscalator) continue;
          if (!underground && Math.abs(sy) > 96) continue;
          const grid = underground ? tiefGrid : (sz > 3.0 ? ogGrid : egGrid);
          if (!grid.isFree(sx, sy)) {
            if (bad.length < 12) bad.push(`${underground ? "tief" : "hall"} ${p.id} t=${step} @(${sx.toFixed(2)},${sy.toFixed(2)},${sz.toFixed(2)})`);
          }
        }
      }
    }
    assert.deepEqual(bad, [], `Commuters outside free 0.25 m walk-grid cells: ${bad.join(" ; ")}`);

    // 0.25 m walk-grid BFS connectivity from South Entrance Door to EG escalators, 1. OG, Upper Platforms & Tiefbahnhof
    const bfsReachable = (grid: ReturnType<typeof makeLevelGrid>, start: readonly [number, number], goal: readonly [number, number], bounds: readonly [number, number, number, number]): boolean => {
      const step = 0.25;
      const toIdx = (x: number, y: number): readonly [number, number] => [Math.round(x / step), Math.round(y / step)];
      const [sx, sy] = toIdx(start[0], start[1]);
      const [gx, gy] = toIdx(goal[0], goal[1]);
      const seen = new Set<number>([(sx + 2000) * 4000 + (sy + 2000)]);
      const queue: (readonly [number, number])[] = [[sx, sy]];
      let head = 0;
      while (head < queue.length) {
        const [cx, cy] = queue[head++]!;
        if (Math.hypot((cx - gx) * step, (cy - gy) * step) <= 1.2) return true;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = cx + dx, ny = cy + dy;
          const wx = nx * step, wy = ny * step;
          if (wx < bounds[0] || wx > bounds[1] || wy < bounds[2] || wy > bounds[3]) continue;
          const k = (nx + 2000) * 4000 + (ny + 2000);
          if (seen.has(k)) continue;
          seen.add(k);
          if (grid.isFree(wx, wy)) queue.push([nx, ny]);
        }
      }
      return false;
    };

    assert.equal(bfsReachable(egGrid, [0.0, 80.0], [0.0, 3.0], [-18, 18, -2, 84]), true, "South door reaches EG escalator landing");
    assert.equal(bfsReachable(egGrid, [0.0, 80.0], [12.3, 3.0], [-18, 18, -2, 84]), true, "South door reaches east Tiefbahnhof escalator gate");
    assert.equal(ogGrid.isFree(0.0, -10.8), true, "1. OG escalator arrival is free");
    assert.equal(bfsReachable(egGrid, [0.0, 80.0], [-16.6, 8.5], [-19, 19, -2, 84]), true, "South door reaches Platform C west lift");
    assert.equal(bfsReachable(egGrid, [0.0, 80.0], [16.6, 15.1], [-19, 19, -2, 84]), true, "South door reaches Platform C east lift");
    assert.equal(bfsReachable(ogGrid, [-17.4, 24.0], [0.0, 28.0], [-19, 19, 16, 36]), true, "1. OG side lift promenade reaches south gallery");
    assert.equal(upAGrid.hasFloor(-18.0, -32.0), true, "Upper Platform A floor exists");
    assert.equal(upBCGrid.hasFloor(-10.0, -11.0), true, "Upper Platform B floor exists");
    assert.equal(upBCGrid.hasFloor(-8.0, 10.0), true, "Upper Platform C floor exists");
    for (const [west, east] of [[-36.0, -23.7], [-15.5, -4.0], [5.0, 16.6], [25.6, 37.3]] as const)
      assert.equal(bfsReachable(tiefGrid, [west + 1, -40], [west + 2, 40], [west - 0.6, east + 0.6, -45, 45]), true, `Lower platform from ${west} m is walkable end to end`);
  }, 60_000);
});

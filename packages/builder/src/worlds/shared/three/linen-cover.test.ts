import { sleepPoses } from "./sleep-poses.ts";
import { residentContacts } from "./sleep-contact-test-support.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { RawShaderMaterial, SkinnedMesh, Vector3, type Mesh, type Object3D } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { setRenderLook } from "../../core/index.ts";
import { bakeBones, bedMotion, linenAt, linenFrame, rigTargets, skinPoint, type BedMotion, type LinenPlan, type OpenFlat, type PlacedBed } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import type { BodyPart, BodyTraffic } from "./body-parts.ts";
import { cityMesh } from "./city-mesh.ts";
import { untexturedCharacter } from "./custom-layer-fit-test-support.ts";
import { flatDetail, flatPreload, FlatLayer } from "./flat-detail.ts";
import { mattressTop } from "./flat-furniture.ts";
import { FlatRoom } from "./flat-room.ts";
import { FlatTasks } from "./flat-tasks.ts";
import { Fabric } from "./linen-geometry.ts";
import { coverPatches, drape, hamper } from "./linen-cover.ts";
import { mattress, pillows, weights } from "./linen-pad.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

const berths: PlacedBed[] = [-1, 1].map(side => ({ id: String(side), at: [side * .37, .45, .34], heading: -Math.PI / 2, scale: 1,
  cover: { id: "-1", edge: side, length: 1.81, width: 1.86, height: .31, offset: side * .37 } }));
const plan: LinenPlan = { berths, keeper: berths[0]!, habit: "make", start: 452, replace: 562 };

function sample(exit: number, roll: number, seconds = 0, m = 410) {
  const state = linenAt(plan, m);
  const loads = weights(state, new Map(berths.map(b => [b.id, { ...bedMotion(b.cover, b.id, m, exit), roll }])));
  const sheet: number[][] = [], pad: number[][] = [], cases: number[][] = [];
  mattress((x, y, z) => pad.push([x, y, z]), 1.86, loads, 0);
  pillows((x, y, z) => cases.push([x, y, z]), loads, 1.86, state.straight);
  drape((x, y, z) => sheet.push([x, y, z]), 1.86, state, loads, seconds);
  return { sheet, pad, cases };
}

function height(points: number[][], x: number, z: number, radius = .045) {
  return Math.max(...points.filter(p => Math.hypot(p[0]! - x, p[2]! - z) < radius).map(p => p[1]!));
}

test("weight sinks the mattress and the pillow, turning and breathing move the sheet and exit casts it off", () => {
  const back = sample(0, 0), side = sample(0, 1), breath = sample(0, 0, 1), left = sample(1, 0), made = sample(1, 0, 0, 500);
  assert.ok(height(back.cases, -.37, .02) < height(made.cases, -.37, .02) - .014);
  assert.ok(height(back.pad, .37, .48) < height(made.pad, .37, .48) - .027);
  const chest = (frame: typeof back) => height(frame.sheet, .37, .49);
  assert.ok(chest(back) > .25 && chest(side) > chest(back) + .04);
  assert.ok(chest(breath) > chest(back));
  assert.ok(Math.min(...left.sheet.map(p => p[2]!)) > .58);
  assert.deepEqual(left, sample(1, 0, 250, 451));
  assert.ok(chest(made) < .07);
});

test("only the open near Detailed room loads the close surfaces", () => {
  try {
    for (const look of ["current", "pixel", "detailed"] as const) {
      setRenderLook(look);
      assert.equal(flatDetail(2.5), look === "detailed");
      assert.equal(flatDetail(9.5), false);
      assert.equal(flatDetail(9.5, true), look === "detailed");
      assert.equal(flatDetail(10.5, true), false);
      assert.equal(flatDetail(50), false);
      assert.equal(flatPreload(13.5), look === "detailed");
      assert.equal(flatPreload(25), false);
    }
  } finally { setRenderLook("current"); }
});

test("ten visits reuse each grid through a turn, then release the whole bed", () => {
  const material = new RawShaderMaterial();
  const traffic = trafficInstances(berths.map(b => ({ id: b.id, mode: "walk", posture: "sleeping", at: b.at,
    bed: bedMotion(b.cover, b.id, 420) })), "modern", {}, undefined, () => "person");
  const flat = { beds: [linenAt({ ...plan, habit: "wash" }, 420)], fixtures: [], near: true };
  for (let i = 0; i < 10; i++) {
    const room = new FlatRoom(), parts: Object3D[] = [], again: Object3D[] = [];
    room.update(flat, traffic, [], 0);
    room.emit(parts, material);
    let freed = 0, bytes = 0;
    for (const part of parts as Mesh[]) {
      const g = part.geometry;
      g.addEventListener("dispose", () => freed++);
      for (const a of Object.values(g.attributes)) bytes += a.array.byteLength;
      bytes += g.index!.array.byteLength;
      assert.ok(g.getAttribute("position").array.every(Number.isFinite));
    }
    assert.ok(bytes > 0 && bytes < 1024 * 1024);
    room.update(flat, traffic, [], 1);
    room.emit(again, material);
    assert.equal(parts.length, 3);
    assert.ok(parts.every((part, j) => part === again[j]));
    room.dispose();
    assert.equal(freed, parts.length);
  }
  material.dispose();
});

test("all edges of the sheet connect neighbouring stitches with the top face up", () => {
  const bed = plan.keeper, state = linenAt(plan, 500);
  const material = new RawShaderMaterial(), fabric = new Fabric(coverPatches, bed, material);
  fabric.update(point => drape(point, 1.86, state, weights(state, new Map()), 0));
  const points = fabric.geometry.getAttribute("position"), index = fabric.geometry.index!;
  let up = 0;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map(n => index.getX(n)) as [number, number, number];
    for (const n of [b, c]) {
      assert.ok(Math.abs(points.getX(a) - points.getX(n)) < .05);
      assert.ok(Math.abs(points.getZ(a) - points.getZ(n)) < .075);
    }
    if (fabric.geometry.getAttribute("normal").getY(a) > .5) up++;
  }
  assert.ok(up > index.count * .27);
  fabric.dispose(); material.dispose();
});

test("the woven rim clears the bed frame on both sides, including the overhang beyond the mattress", () => {
  for (const keeper of berths) {
    const { width } = linenFrame(keeper);
    const [basket] = hamper(linenAt({ ...plan, keeper, habit: "wash" }, 480), width / 2);
    const frame = width / 2 + .066;
    assert.ok(keeper.cover.edge * basket - .153 >= frame + .018);
  }
});

test("the simple bed keeps its original sleeping and made image, folds when left and strips on wash day", () => {
  for (const look of ["current", "pixel", "detailed"] as const) {
    setRenderLook(look);
    try {
      const view = new FlatLayer();
      const snapshots = (["make", "wash", "leave"] as const).map(habit => {
        const read = (minute: number) => {
          const state = linenAt({ ...plan, habit }, minute), bodies = { traffic: [], pending: false };
          const room = view.prepare({ beds: [state], fixtures: [], near: false }, [], bodies, 0);
          assert.equal(room, undefined);
          assert.equal(bodies.pending, false);
          assert.equal(view.visible(null, false), null);
          const hidden = view.visible(null, true);
          assert.ok(!hidden?.has("bedding/-1/pad"));
          return [!!hidden?.has("bedding/-1/sheet"), bodies.traffic.length];
        };
        return [read(420), read(451), read(475), read(600)];
      });
      const original = [false, 0], folded = [true, 1], bare = [true, 0];
      if (look !== "detailed") assert.deepEqual(snapshots, Array(3).fill(Array(4).fill(original)));
      else assert.deepEqual(snapshots, [[original, folded, original, original], [original, folded, bare, original], [original, folded, folded, folded]]);
      view.dispose();
    } finally { setRenderLook("current"); }
  }
});

test("the bare ticking has shallow dimples and adjacent stitches stay close in the keeper's hands", () => {
  const state = { ...linenAt({ ...plan, habit: "wash" }, 455), gather: .81 };
  const loads = weights(state, new Map()), shades: number[] = [];
  mattress((x, _y, z, _color, shade) => {
    if (Math.abs(x) < .7 && z > 0 && z < 1.5) shades.push(shade!);
  }, 1.86, loads, 1);
  assert.ok(Math.max(...shades) - Math.min(...shades) < .02);
  const sheet: number[][] = [], stride = coverPatches[0][0] + 1;
  drape((x, y, z) => sheet.push([x, y, z]), 1.86, state, loads, 0);
  for (const [i, p] of sheet.entries()) {
    for (const j of [i % stride === 0 ? i : i - 1, i - stride]) {
      if (j >= 0) assert.ok(Math.hypot(...p.map((v, k) => v - sheet[j]![k]!)) < .011);
    }
  }
});

test("the hem spans both elbows as they move outwards halfway through a turn", () => {
  for (const roll of [-.5, 0, .5]) {
    const { sheet } = sample(0, roll, 5);
    for (const edge of [-1, 1]) {
      const row = sheet.filter(p => Math.abs(p[0]! - .606 * edge) < .02 && p[2]! >= .38 && p[2]! <= .41);
      assert.ok(row.length > 0 && row.every(p => p[1]! >= .23), edge + " at " + roll);
    }
  }
});

test("the pillow centres and the foot of the duvet follow both sleepers", () => {
  const { cases, sheet } = sample(0, 0);
  for (const side of [-1, 1]) {
    const centre = cases[(side < 0 ? 0 : 2 * 29 * 19) + 9 * 29 + 14]!;
    assert.ok(Math.abs(centre[0]! - side * .37) < .001);
    assert.ok(Math.abs(centre[2]! - .064) < .001);
    assert.ok(centre[1]! < .13);
    assert.ok(height(sheet, side * .37, 1.68, .035) > .3);
  }
});

test("the shared cover drops between occupied berths without collapsing on the shoulders", () => {
  const state = linenAt(plan, 180);
  for (const minute of [180, 190, 1415]) {
    const loads = weights(state, new Map(berths.map(b => [b.id, bedMotion(b.cover, b.id, minute)])), .709);
    const sheet: number[][] = [];
    drape((x, y, z) => sheet.push([x, y, z]), 1.86, state, loads, 0, true);
    const middle = sheet.filter(p => Math.abs(p[0]!) < .01 && p[2]! > .44 && p[2]! < .92);
    assert.ok(middle.length && Math.max(...middle.map(p => p[1]!)) < .07);
    for (const side of [-.37, .37]) assert.ok(height(sheet, side, .39) > .244);
  }
});

interface SheetTri { ax: number; ay: number; az: number; bx: number; by: number; bz: number; cx: number; cy: number; cz: number; minX: number; maxX: number; minZ: number; maxZ: number }

function sheetSurface(state: ReturnType<typeof linenAt>, sleeps: ReadonlyMap<string, BedMotion>, metre: number, rise: number, fitted = false) {
  const { width } = linenFrame(state.plan.keeper), loads = weights(state, sleeps, metre), pts: [number, number, number][] = [];
  drape((x, y, z) => pts.push([x, rise ? y + rise * Math.min(1, Math.max(0, (y + .154) / .12)) : y, z]), width, state, loads, 0, fitted);
  const cols = coverPatches[0][1], rows = coverPatches[0][0], stride = rows + 1;
  const byCol: SheetTri[][] = Array.from({ length: cols }, () => []);
  const push = (col: number, a: [number, number, number], b: [number, number, number], c: [number, number, number]) => byCol[col]!.push({
    ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2], cx: c[0], cy: c[1], cz: c[2],
    minX: Math.min(a[0], b[0], c[0]), maxX: Math.max(a[0], b[0], c[0]), minZ: Math.min(a[2], b[2], c[2]), maxZ: Math.max(a[2], b[2], c[2]),
  });
  const hemPts = Array.from({ length: cols + 1 }, (_, i) => [pts[i * stride]![0], pts[i * stride]![2]] as const);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const p00 = pts[i * stride + j]!, p01 = pts[i * stride + j + 1]!, p10 = pts[(i + 1) * stride + j]!, p11 = pts[(i + 1) * stride + j + 1]!;
    push(i, p00, p01, p10); push(i, p01, p11, p10);
  }
  const half = width * .5 + .053;
  const colOf = (x: number) => Math.max(0, Math.min(cols - 1, Math.floor((x / half + 1) * cols * .5)));
  const hemAt = (x: number) => hemPts[colOf(x)]![1];
  const heightAt = (x: number, z: number): number | undefined => {
    let maxY: number | undefined;
    const center = colOf(x), lo = Math.max(0, center - 3), hi = Math.min(cols - 1, center + 3);
    for (let col = lo; col <= hi; col++) for (const t of byCol[col]!) {
      if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
      const d = (t.bx - t.ax) * (t.cz - t.az) - (t.cx - t.ax) * (t.bz - t.az);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((x - t.ax) * (t.cz - t.az) - (t.cx - t.ax) * (z - t.az)) / d;
      if (u < -1e-5 || u > 1 + 1e-5) continue;
      const v = ((t.bx - t.ax) * (z - t.az) - (x - t.ax) * (t.bz - t.az)) / d;
      if (v < -1e-5 || u + v > 1 + 1e-5) continue;
      const y = t.ay + u * (t.by - t.ay) + v * (t.cy - t.ay);
      if (maxY === undefined || y > maxY) maxY = y;
    }
    return maxY;
  };
  return { hemAt, heightAt };
}

test("other modern sleepers (3-berth family, GLB adults and child, procedural double and single, robot) stay under the duvet", async () => {
  await preloadBodyModels(["people-near", "robot"]);
  const glbCache = new Map<string, { scene: Object3D; rig: ReturnType<typeof personRig> }>();
  const loadGlb = async (character: string) => {
    let entry = glbCache.get(character);
    if (!entry) {
      const parsed = await untexturedCharacter(character.replaceAll("/", "-") + ".glb");
      const scene = clone(parsed.scene);
      entry = { scene, rig: personRig(scene) };
      glbCache.set(character, entry);
    }
    return entry;
  };
  const closeCam = { w: 1280, h: 860, scale: 600, down: [0, -1, 0] as const, project: () => ({ x: 640, y: 430, depth: 0 }) };
  const makeBeds = (entries: readonly { id: string; offset: number; scale: number; edge: number }[], unit: number, width: number): PlacedBed[] =>
    entries.map(e => ({ id: e.id, at: [0, .31 * unit, e.offset * unit], heading: 0, scale: e.scale * unit,
      cover: { id: entries[0]!.id, edge: e.edge, length: 1.81 * unit, width: width * unit, height: .31 * unit, offset: e.offset * unit } }));

  const cases = [
    { label: "almagro-vega-3berth-lockdown", unit: .5874, metre: .4167, width: 1.86, lockdown: true,
      berths: [{ id: "lucia", offset: -.613, scale: 1, edge: -1 }, { id: "diego", offset: 0, scale: 1, edge: 0 }, { id: "alma", offset: .613, scale: .77, edge: 1 }],
      chars: new Map([["lucia", "almagro/lucia"], ["diego", "almagro/diego"], ["alma", "almagro/child"]]), children: new Set(["alma"]) },
    { label: "almagro-couple-lockdown", unit: .5874, metre: .4167, width: 1.86, lockdown: true,
      berths: [{ id: "ines", offset: -.37, scale: 1, edge: -1 }, { id: "tomas", offset: .37, scale: 1, edge: 1 }],
      chars: new Map([["ines", "almagro/ines"], ["tomas", "almagro/tomas"]]), children: new Set<string>() },
    { label: "almagro-single", unit: .5874, metre: .4167, width: 1.35, lockdown: false,
      berths: [{ id: "rosa", offset: 0, scale: 1, edge: -1 }],
      chars: new Map([["rosa", "almagro/rosa"]]), children: new Set<string>() },
    { label: "berlin-double", unit: .5874, metre: .4167, width: 1.86, lockdown: false,
      berths: [{ id: "stefan", offset: -.37, scale: 1, edge: -1 }, { id: "katrin", offset: .37, scale: 1, edge: 1 }],
      chars: new Map<string, string>(), children: new Set<string>() },
    { label: "amsterdam-single", unit: .5874, metre: .4167, width: 1.35, lockdown: false,
      berths: [{ id: "noor", offset: 0, scale: 1, edge: -1 }],
      chars: new Map<string, string>(), children: new Set<string>() },
    { label: "amsterdam-small-double", unit: .326, metre: .231, width: 1.86, lockdown: false,
      berths: [{ id: "emre", offset: -.37, scale: 1, edge: -1 }, { id: "selin", offset: .37, scale: 1, edge: 1 }],
      chars: new Map<string, string>(), children: new Set<string>() },
    { label: "berlin-child-single", unit: .5874, metre: .4167, width: 1.35, lockdown: false,
      berths: [{ id: "jonas", offset: 0, scale: .77, edge: -1 }],
      chars: new Map<string, string>(), children: new Set(["jonas"]) },
    { label: "berlin-mixed-robot", unit: .5874, metre: .4167, width: 1.86, lockdown: false,
      berths: [{ id: "kemal", offset: -.37, scale: 1, edge: -1 }, { id: "aylin", offset: .37, scale: 1, edge: 1 }],
      chars: new Map<string, string>(), children: new Set<string>(), robots: new Set(["aylin"]) },
  ];

  const countPokes = async (parts: readonly BodyPart[], keeper: PlacedBed, surface: ReturnType<typeof sheetSurface>, unit: number, metre: number, id: string) => {
    const mine = parts.filter(p => p.id === id), charPart = mine.find(p => p.character);
    const { origin, heading } = linenFrame(keeper), c = Math.cos(heading), s = Math.sin(heading);
    let pokes = 0;
    const check = (wx: number, wy: number, wz: number) => {
      const dx = wx - origin[0], dy = wy - origin[1], dz = wz - origin[2];
      const bx = (-s * dx + c * dz) / unit, by = dy / unit, bz = (-c * dx - s * dz) / unit;
      if (bz < surface.hemAt(bx) + .01) return;
      const sy = surface.heightAt(bx, bz);
      if (sy !== undefined && (by - sy) * unit / metre > .003) pokes++;
    };
    if (charPart?.character) {
      const draw = charPart.character, { scene, rig } = await loadGlb(draw.character);
      const size = charPart.scale, sc = size * draw.legs / rig.legLength;
      scene.position.set(charPart.at[0]!, charPart.at[1]!, charPart.at[2]!);
      scene.rotation.set(0, Math.atan2(charPart.turn[0]!, charPart.turn[1]!), 0);
      scene.scale.setScalar(sc);
      poseRig(rig, draw.targets ?? rigTargets(draw.rest, draw.pose, draw.surfaces), size / sc);
      scene.updateMatrixWorld(true);
      const v = new Vector3();
      scene.traverse(node => {
        if (!(node instanceof SkinnedMesh) || !node.visible) return;
        const pos = node.geometry.getAttribute("position");
        for (let i = 0; i < pos.count; i++) { node.getVertexPosition(i, v).applyMatrix4(node.matrixWorld); check(v.x, v.y, v.z); }
      });
    } else for (const part of mine) {
      const [tc = 1, ts = 0] = part.turn, [ax = 0, ay = 0, az = 0] = part.at;
      const skin = part.mesh.skin;
      if (skin && part.pose) {
        const verts = part.mesh.packedVertices ?? new Float32Array(part.mesh.vertices);
        const buf = skin.buffer ?? bakeBones(verts, skin.rest, skin.measures, skin.bone);
        for (let vi = 0; vi < verts.length / 6; vi++) {
          const p = skinPoint([verts[vi * 6]!, verts[vi * 6 + 1]!, verts[vi * 6 + 2]!], buf[vi * 2]!, buf[vi * 2 + 1]!, part.pose);
          check(ax + part.scale * (tc * p[0] - ts * p[2]), ay + part.scale * p[1], az + part.scale * (ts * p[0] + tc * p[2]));
        }
      } else for (const face of part.mesh.faces) for (const [x = 0, y = 0, z = 0] of face.points) {
        check(ax + part.scale * (tc * x - ts * z), ay + part.scale * y, az + part.scale * (ts * x + tc * z));
      }
    }
    return pokes;
  };

  setRenderLook("detailed");
  try {
    for (const tc of cases) {
      const placed = makeBeds(tc.berths, tc.unit, tc.width);
      const bedPlan: LinenPlan = { keeper: placed[0]!, berths: placed, habit: "make", start: 452, replace: 562 };
      const looks = Object.assign((id: string) => tc.robots?.has(id) ? "robot" as const : "person" as const, {
        character: (id: string) => tc.chars.get(id),
        child: (id: string) => tc.children.has(id),
      }) as NonNullable<Parameters<typeof trafficInstances>[4]>;
      const mesh = cityMesh();
      mesh.looks = looks;
      for (const minute of [180, 1415]) {
        const state = linenAt(bedPlan, minute);
        const flat: OpenFlat = {
          beds: [state], near: true, lockdown: tc.lockdown,
          fixtures: [{ name: "cooker-60", at: [9, 0, 9], heading: 0, scale: [tc.metre, tc.metre, tc.metre] }],
        };
        const poses = placed.map(b => ({ id: b.id, mode: "walk" as const, posture: "sleeping" as const, at: b.at, heading: b.heading, scale: b.scale, bed: bedMotion(b.cover, b.id, minute, 0), roomLight: 4 }));
        const traffic = trafficInstances(poses, "modern", {}, undefined, looks) as BodyTraffic[];
        const raw = (robotBodyFrame(closeCam, mesh, null, traffic, Infinity, null, { tick: minute }).traffic ?? []) as BodyPart[];
        const tasks = new FlatTasks();
        const tucked = tasks.update(flat, traffic, raw, 0) as BodyPart[];
        tasks.dispose();
        const sleeps = new Map(poses.map(p => [p.id, p.bed]));
        const rise = tc.lockdown ? (mattressTop * tc.metre - placed[0]!.cover.height) / tc.unit : 0;
        const surface = sheetSurface(state, sleeps, tc.metre, rise, tc.lockdown);
        for (const b of placed) {
          const pokes = await countPokes(tucked, placed[0]!, surface, tc.unit, tc.metre, b.id);
          assert.equal(pokes, 0, `${tc.label} ${b.id} at ${minute} had ${pokes} protruding vertices`);
        }
        if (tc.label === "berlin-double" && minute === 180) {
          // Verify the check fails without the tucked pose rule.
          const rawPokes = await countPokes(raw, placed[0]!, surface, tc.unit, tc.metre, "katrin");
          assert.ok(rawPokes > 100, `expected raw double sleeper to poke before fix, got ${rawPokes}`);
        }
        if (tc.label === "berlin-mixed-robot" && minute === 1415) {
          const rawPokes = await countPokes(raw, placed[0]!, surface, tc.unit, tc.metre, "aylin");
          assert.ok(rawPokes > 100, `expected raw robot sleeper to poke before fix, got ${rawPokes}`);
        }
      }
    }
  } finally { setRenderLook("current"); }
}, 30000);

test("the finished cover clears the weighted resident vertices at rest and in a turn", async () => {
  const pose = await residentContacts(), metre = .709;
  for (const name of ["side", "curled", "reaching", "back", "raised", "stomach", "spoon", "shoulder", "facing", "backs"] as const) {
    for (const [phase, delta] of [[1, -.12], [1, .12], [.4, .12], [.55, -.12], [.9, -.12]] as const) {
      const { people, readers } = pose(berths, metre, name, phase, delta);
      for (const alone of name in sleepPoses ? [false, true] : [false]) {
        if (alone) people.delete(berths[0]!.id);
        const surface = sheetSurface(linenAt(plan, 180), people, metre, 0, true);
        let maximum = 0, count = 0;
        for (const read of alone ? readers.slice(1) : readers) read((x, y, z) => {
          if (z < surface.hemAt(x) + .01) return;
          const top = surface.heightAt(x, z);
          assert.ok(top !== undefined, "missing fabric over a covered limb");
          maximum = Math.max(maximum, (y - top) / metre);
          count++;
        });
        assert.ok(count > (alone ? 500 : 1000), name + " covered " + count);
        assert.ok(maximum < (phase === 1 ? .005 : .015), name + " at " + phase + " overlaps by " + maximum);
      }
    }
  }
}, 30000);

test("the rolled duvet edge stays distinct from the white sheet as a sleeper gets up", () => {
  const b = berths[1]!, state = linenAt(plan, 862), edge: number[] = [];
  const loads = weights(state, new Map([[b.id, bedMotion(b.cover, b.id, 862, .31)]]));
  drape((x, _y, _z, [red, green]) => { if (Math.abs(x - .37) < .014) edge.push(green - red); }, 1.86, state, loads, 0, true);
  // The return underneath, the rolled lip and the first two rows facing the foot of the bed.
  assert.equal(edge.length, coverPatches[0][0] + 1);
  assert.ok(edge.slice(0, 6).every(contrast => contrast > .1));
});

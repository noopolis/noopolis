import { Box3, Mesh, MeshStandardMaterial, Ray, Texture, Triangle, Vector3, type BufferGeometry } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { expect, it } from "vitest";
import { loadLandmarkFile } from "#landmark-models";
import { fittedCarvings } from "./landmark-carvings.ts";
import { portrait, portraitSeed, readPortraits, type Portrait } from "./landmark-portraits.ts";
import { stoneFragmentShader } from "./landmark-stone-shader.ts";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(() => ({ name: "noImages", loadMaterial: async () => new MeshStandardMaterial() }));
async function read(id: string) {
  const data = (await loadLandmarkFile(id))!;
  const { scene, parser } = await loader.parseAsync(Uint8Array.from(data).buffer, "");
  const meshes = scene.children.filter((m): m is Mesh => m instanceof Mesh);
  return { meshes, parser, bytes: data.byteLength };
}

const sites = [
  ["poet", 2.95, 54.5, -.6, 3.06, 0], ["panther", 3.08, 35.9, -13.325, 5.43, 0],
  ["lyre", 1.66, 55.349, -1.449, 1.075, -54.74], ["drama", 1.66, 55.349, .249, 1.075, 55.31],
  ["tablet", 1.58, 53.651, .249, 1.075, 132.14], ["scroll", 1.6, 53.651, -1.449, 1.075, 231.30],
  ["lion", 3.08, 35.9, 12.125, 5.43, 0], ["gable", 2.19, 29.6, -.6, 19.77, 0],
] as const;

async function hallKit() {
  const library = (await read("stone-casts-near")).meshes;
  const poses = new Map(library.map(m => [m.name, m.geometry]));
  const hall = (await read("konzerthaus-near")).meshes[0]!;
  const places = hall.userData["casts"] as Parameters<typeof fittedCarvings>[1];
  return { poses, hall, places };
}

it("fits the eight sculptures at every resolution without a second casting on the stairs or the gable", async () => {
  const { poses, hall, places } = await hallKit();
  const portraits = new Map<string, Portrait>();
  for (const [name, height, east, north, foot, turn] of sites) {
    const { meshes, parser, bytes } = await read("portico-" + name);
    expect(bytes).toBeLessThan(900000);
    expect(parser.json.images).toHaveLength(1);
    expect(poses.has(name)).toBe(false);
    const matches = places.filter(([key]) => key === name);
    expect(matches).toHaveLength(1);
    const at = matches[0]!;
    expect(at[4]).toBeCloseTo(east, 3);
    expect(at[8]).toBeCloseTo(north, 3);
    expect(at[12]).toBeCloseTo(foot, 3);
    expect(at[3]).toBeCloseTo(Math.cos(turn * Math.PI / 180), 3);
    expect(at[7]).toBeCloseTo(Math.sin(turn * Math.PI / 180), 3);
    const group = portrait(name, meshes, new Texture());
    portraits.set(name, group);
    for (const [i, level] of group.levels.entries()) {
      expect(level.index!.count / 3).toBeLessThanOrEqual([25000, 6000, 1200][i]!);
      level.computeBoundingBox();
      const bounds = level.boundingBox!;
      expect(Math.abs(bounds.min.y)).toBeLessThan(.005);
      expect(Math.abs(bounds.max.y - height)).toBeLessThan(.025);
      if (i !== 2) expect(level.getAttribute("tangent").count).toBe(level.getAttribute("position").count);
      if (name === "lion" || name === "panther") {
        const points = level.getAttribute("position");
        let feet = 0;
        for (let k = 0; k < points.count; k++) if (points.getY(k) < .02) {
          expect(Math.abs(points.getX(k))).toBeLessThan(.95);
          expect(points.getZ(k)).toBeGreaterThan(-2.1);
          expect(points.getZ(k)).toBeLessThan(2.2);
          feet++;
        }
        expect(feet).toBeGreaterThan(0);
      }
    }
  }
  expect(places.filter(at => at[4]! > 33 && at[4]! < 39)).toHaveLength(2);
  expect(places.filter(at => at[4]! > 29 && at[4]! < 30 && at[12]! > 19 && at[12]! < 22)).toHaveLength(1);
  const { geometry, select } = fittedCarvings(hall.geometry, places, poses, portraits);
  const c = geometry.getAttribute("color"), p = geometry.getAttribute("position");
  for (const [name, , east, north, foot] of sites) {
    const group = portraits.get(name)!;
    for (const [i, distance] of [3, 16, 27.5, 38].entries()) {
      select(new Vector3(east + distance, foot, -north));
      let count = 0, low = Infinity;
      for (let j = 0; j < geometry.drawRange.count; j++) {
        const k = geometry.index!.getX(j), seed = Math.round(c.getZ(k) * 255);
        if (seed === portraitSeed + group.slot) {
          count++;
          low = Math.min(low, p.getY(k));
        }
      }
      // A gable keeps its one close shape from far off to the wall.
      const level = name === "gable" ? 0 : i;
      expect(count, name + distance).toBe(group.levels[level]?.index!.count ?? 0);
      if (count) expect(low).toBeCloseTo(foot, 2);
    }
  }
  select(undefined);
  expect(hall.geometry.drawRange.count).toBe(Infinity);
  expect(geometry.drawRange.count).toBe(0);
});

it("keeps the fixed silhouettes opaque if a close file fails and removes the front roof bowls", async () => {
  const { poses, hall, places } = await hallKit();
  const c = hall.geometry.getAttribute("color"), p = hall.geometry.getAttribute("position");
  const lion = places.findIndex(([name]) => name === "lion");
  const feet: number[] = [];
  let bowls = 0;
  for (let i = 0; i < p.count; i++) {
    if (Math.round(c.getW(i) * 255) === lion) feet.push(i);
    if (p.getX(i) > 20 && p.getY(i) > 29.9 && Math.abs(p.getZ(i)) > 12 && Math.round(c.getX(i) * 255) === 10) bowls++;
  }
  expect(bowls).toBe(0);
  expect(feet.length).toBeGreaterThan(100);
  const { select } = fittedCarvings(hall.geometry, places, poses);
  select(new Vector3(35, 6, -12));
  expect(feet.every(i => c.getW(i) === 1)).toBe(true);
});

it("exchanges the angular ornaments only within six metres of the capital using one shared geometry", async () => {
  const { poses, hall, places } = await hallKit();
  const columns = places.filter(([name]) => name === "ionic");
  expect(columns).toHaveLength(6);
  const { select, capitals } = fittedCarvings(hall.geometry, places, poses);
  expect(capitals).toBeDefined();
  expect(capitals!.places).toHaveLength(6);
  for (const [i, column] of columns.entries()) {
    const visibleAt = (gap: number) => {
      select(new Vector3(column[4]! + .674 + gap, 16.57, -column[8]!));
      return capitals!.places[i]!.visible;
    };
    expect(visibleAt(5.96)).toBe(true);
    expect(visibleAt(6.04)).toBe(false);
  }
});

it("loads the compact phone portrait pack without normal maps on phone tier within the 1.5 MB wire budget", async () => {
  const phonePack = (await loadLandmarkFile("portico-phone"))!;
  const phoneCasts = (await loadLandmarkFile("stone-casts-phone"))!;
  expect(phonePack.byteLength + phoneCasts.byteLength).toBeLessThan(1_500_000);
  const previousWidth = globalThis.innerWidth;
  Object.defineProperty(globalThis, "innerWidth", { value: 390, configurable: true });
  try {
    const portraits = await readPortraits();
    expect(portraits.size).toBe(sites.length);
    for (const [name, height] of sites) {
      const group = portraits.get(name)!;
      expect(group.normal).toBeUndefined();
      expect(group.levels).toHaveLength(1);
      const shape = group.levels[0]!;
      expect(shape.index!.count / 3).toBeLessThanOrEqual(6000);
      shape.computeBoundingBox();
      expect(Math.abs(shape.boundingBox!.min.y)).toBeLessThan(.005);
      expect(Math.abs(shape.boundingBox!.max.y - height)).toBeLessThan(.025);
    }
  } finally {
    Object.defineProperty(globalThis, "innerWidth", { value: previousWidth, configurable: true });
  }
});

it("fits both tower gable reliefs on the square-facing pediments within the phone wire and texture budgets", async () => {
  const towerPhone = (await loadLandmarkFile("tower-gables-phone"))!;
  expect(towerPhone.byteLength).toBeLessThan(600_000);
  const towers = [
    ["french", "franzoesischer-dom-near", "french-gable"],
    ["german", "deutscher-dom-near", "german-gable"],
  ] as const;
  for (const [group, buildingFile, name] of towers) {
    const { meshes, parser, bytes } = await read("portico-" + name);
    expect(bytes).toBeLessThan(900_000);
    expect(parser.json.images).toHaveLength(1);
    const loaded = portrait(name, meshes, new Texture());
    expect(loaded.slot).toBe(0);
    for (const [i, level] of loaded.levels.entries()) {
      expect(level.index!.count / 3).toBeLessThanOrEqual([25000, 6000, 1200][i]!);
      level.computeBoundingBox();
      const bounds = level.boundingBox!;
      expect(Math.abs(bounds.min.y)).toBeLessThan(.005);
      expect(Math.abs(bounds.max.y - 5.2)).toBeLessThan(.03);
      expect(bounds.max.x - bounds.min.x).toBeGreaterThan(22.5);
      expect(bounds.max.x - bounds.min.x).toBeLessThan(23.1);
      if (name === "german-gable") {
        expect(bounds.max.z).toBeGreaterThanOrEqual(0.30);
        expect(bounds.max.z).toBeLessThanOrEqual(0.45);
      }
      const color = level.getAttribute("color");
      expect(color, name + "-" + i + " color").toBeDefined();
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < color.count; k++) {
        const v = color.getX(k);
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      expect(lo, name + "-" + i + " dark gap").toBeLessThan(0.40);
      expect(hi, name + "-" + i + " lit crest").toBeGreaterThan(0.85);
    }
    const building = (await read(buildingFile)).meshes[0]!;
    const places = building.userData["casts"] as Parameters<typeof fittedCarvings>[1];
    const matches = places.filter(([key]) => key === name);
    expect(matches).toHaveLength(1);
    const at = matches[0]!;
    expect(at[12]).toBeCloseTo(15.8, 2);
    const phoneMap = await readPortraits(true, group);
    expect(phoneMap.size).toBe(1);
    const phoneGable = phoneMap.get(name)!;
    expect(phoneGable.normal).toBeUndefined();
    expect(phoneGable.slot).toBe(0);
    expect(phoneGable.levels).toHaveLength(1);
    expect(phoneGable.levels[0]!.index!.count / 3).toBeLessThanOrEqual(6000);
    expect(phoneGable.levels[0]!.getAttribute("color")).toBeDefined();
  }
});

it("orthonormalizes every portrait normal and tangent so no vertex produces NaN shading", async () => {
  const all = [...sites.map(([name]) => name), "french-gable", "german-gable"];
  const nv = new Vector3(), tv = new Vector3();
  for (const name of all) {
    const { meshes } = await read("portico-" + name);
    const group = portrait(name, meshes, new Texture());
    for (const [i, level] of group.levels.entries()) {
      if (i === 2) continue;
      const n = level.getAttribute("normal"), t = level.getAttribute("tangent");
      expect(t, name + "-" + i).toBeDefined();
      let bad = 0, flips = 0;
      for (let k = 0; k < n.count; k++) {
        nv.fromBufferAttribute(n, k);
        tv.fromBufferAttribute(t, k);
        const w = t.getW(k);
        const proj = tv.clone().addScaledVector(nv, -nv.dot(tv));
        if (!Number.isFinite(nv.x) || !Number.isFinite(tv.x) || !Number.isFinite(w) ||
            Math.abs(w) < 0.5 || nv.lengthSq() < 0.9 || proj.lengthSq() < 0.9) bad++;
      }
      const idx = level.index!;
      for (let k = 0; k < idx.count; k += 3) {
        const w0 = Math.sign(t.getW(idx.getX(k)));
        const w1 = Math.sign(t.getW(idx.getX(k + 1)));
        const w2 = Math.sign(t.getW(idx.getX(k + 2)));
        if (w0 !== w1 || w1 !== w2) flips++;
      }
      expect(bad, name + "-" + i).toBe(0);
      expect(flips, name + "-" + i + " tangent flips").toBe(0);
    }
  }
});

it("keeps every gable relief LOD outward-facing with positive volume", async () => {
  for (const name of ["german-gable", "french-gable", "gable"]) {
    const { meshes } = await read("portico-" + name);
    for (const mesh of meshes) {
      const pos = mesh.geometry.getAttribute("position"), idx = mesh.geometry.index!;
      let nzPos = 0, vol6 = 0;
      for (let t = 0; t < idx.count; t += 3) {
        const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
        const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
        const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
        const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
        if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) >= 0) nzPos++;
        vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
      }
      expect(vol6 / 6, mesh.name + " signed volume").toBeGreaterThan(1.0);
      expect(nzPos / (idx.count / 3), mesh.name + " outward +Z ratio").toBeGreaterThan(0.8);
    }
  }
});

function faces(shape: BufferGeometry, keep: (corner: number) => boolean, place: (point: Vector3) => Vector3) {
  const pos = shape.getAttribute("position"), index = shape.index!;
  const read = (i: number) => place(new Vector3().fromBufferAttribute(pos, index.getX(i)));
  const triangles: Triangle[] = [];
  for (let i = 0; i < index.count; i += 3) {
    if (keep(index.getX(i))) triangles.push(new Triangle(read(i), read(i + 1), read(i + 2)));
  }
  return triangles;
}

function cuts(a: Triangle, b: Triangle) {
  const ray = new Ray(), hit = new Vector3();
  function crosses(from: Vector3, to: Vector3) {
    ray.origin.copy(from);
    ray.direction.subVectors(to, from).normalize();
    return ray.intersectTriangle(b.a, b.b, b.c, false, hit) && hit.distanceToSquared(from) <= to.distanceToSquared(from);
  }
  return crosses(a.a, a.b) || crosses(a.b, a.c) || crosses(a.c, a.a);
}

it("keeps all four seated carvings clear of the actual bowls and pedestal at every distance", async () => {
  const { hall, places } = await hallKit();
  const base = hall.geometry, c = base.getAttribute("color"), p = base.getAttribute("position");
  const marble = faces(base, i => c.getW(i) === 1 && Math.round(c.getX(i) * 255) === 15 && p.getX(i) > 50, v => v)
    .map(t => ({ t, box: new Box3().setFromPoints([t.a, t.b, t.c]) }));
  expect(marble.length).toBeGreaterThan(900);
  for (const name of ["drama", "lyre", "tablet", "scroll"]) {
    const id = places.findIndex(([key]) => key === name);
    const [, ...m] = places[id]!;
    const levels = [faces(base, i => Math.round(c.getW(i) * 255) === id, v => v)];
    for (const { geometry } of (await read("portico-" + name)).meshes) {
      geometry.computeBoundingBox();
      const bottom = geometry.boundingBox!.min.y;
      levels.push(faces(geometry, () => true, v => new Vector3(
        m[3]! + m[0]! * v.x + m[2]! * v.z, m[11]! + v.y - bottom, -m[7]! - m[4]! * v.x - m[6]! * v.z,
      )));
    }
    expect(levels).toHaveLength(4);
    for (const level of levels) {
      expect(level.length).toBeGreaterThan(400);
      const box = new Box3();
      let count = 0;
      for (const triangle of level) {
        box.setFromPoints([triangle.a, triangle.b, triangle.c]);
        for (const fixed of marble) {
          if (!box.intersectsBox(fixed.box)) continue;
          if (cuts(triangle, fixed.t) || cuts(fixed.t, triangle)) count++;
        }
      }
      expect(count, name).toBe(0);
    }
  }
});

it("binds sculpted gable stone strictly to portrait slots with zero height checks and keeps phone sun hollows", () => {
  const start = stoneFragmentShader.indexOf("else if(kind==PLASTER||kind==RELIEF)");
  const end = stoneFragmentShader.indexOf("else if(kind==STATUE)", start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const reliefBlock = stoneFragmentShader.slice(start, end);
  const gableLine = stoneFragmentShader.split("\n").find((l) => l.includes("bool hall=") && l.includes("gf=")) ?? "";
  expect(gableLine.length).toBeGreaterThan(20);
  expect(reliefBlock).not.toMatch(/vOwn\.y\s*[<>]/);
  expect(reliefBlock).toContain("vKind.y==(hall?255:248)");
  expect(gableLine).not.toMatch(/vOwn\.y\s*[<>]/);
  expect(gableLine).toContain("vKind.y==(hall?255:248)");
  expect(stoneFragmentShader).toContain("clamp(vOpen,.25,1.)");
  expect(stoneFragmentShader).toContain("if(gable)open=.88;");
});

it("keeps every non-gable relief uniform foot to head", async () => {
  const specs = [
    { building: "deutscher-dom-near", site: "german-gable", slotSeed: 248 },
    { building: "franzoesischer-dom-near", site: "french-gable", slotSeed: 248 },
    { building: "konzerthaus-near", site: "gable", slotSeed: 255 },
  ] as const;
  for (const s of specs) {
    const { meshes: [baseMesh] } = await read(s.building);
    const casts = baseMesh!.userData["casts"] as readonly (readonly [string, ...number[]])[];
    const gableId = casts.findIndex(([name]) => name === s.site);
    expect(gableId, s.site).toBeGreaterThanOrEqual(0);
    const c = baseMesh!.geometry.getAttribute("color")!;
    const p = baseMesh!.geometry.getAttribute("position")!;
    // Every non-gable RELIEF vertex (east-porch plaques and unchanged side/back gables) must stay < portraitSeed foot to head.
    let otherReliefVerts = 0, gableVerts = 0;
    for (let i = 0; i < c.count; i++) {
      const finish = Math.round(c.getX(i) * 255), seed = Math.round(c.getZ(i) * 255), castId = Math.round(c.getW(i) * 255);
      if (castId === gableId) {
        expect(seed, `${s.building} coarse gable seed`).toBe(s.slotSeed);
        gableVerts++;
      } else if (finish === 13) {
        expect(seed, `${s.building} non-gable relief site ${castId}`).toBeLessThan(portraitSeed);
        otherReliefVerts++;
      } else if (finish === 2 && seed === 255) {
        expect(s.building, "only hall tympanum plaster uses slot 255").toBe("konzerthaus-near");
        expect(p.getX(i)).toBeGreaterThan(29.5);
        expect(p.getY(i)).toBeGreaterThan(19.5);
      }
    }
    expect(gableVerts).toBeGreaterThan(400);
    expect(otherReliefVerts).toBeGreaterThan(500);
  }
});

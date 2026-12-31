import { Mesh, MeshStandardMaterial, Vector3, type BufferGeometry } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { expect, it } from "vitest";
import { loadLandmarkFile } from "#landmark-models";
import { fittedCarvings } from "./landmark-carvings.ts";
import { gableFade, portrait, portraitSeed } from "./landmark-portraits.ts";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(() => ({ name: "noImages", loadMaterial: async () => new MeshStandardMaterial() }));
type Point = [number, number, number];
const step = .08;

async function meshes(id: string) {
  const data = (await loadLandmarkFile(id))!;
  const { scene } = await loader.parseAsync(Uint8Array.from(data).buffer, "");
  return scene.children.filter((m): m is Mesh => m instanceof Mesh);
}

// The curve that the stone shader lays over the baked shade.
const tone = (ao: number) => {
  const x = Math.min(1, Math.max(0, (ao - .25) / .7));
  return .28 + .72 * x * x * (3 - 2 * x);
};

/** Mean shade of the picture that an eye in front of the gable sees, hidden parts left out. */
function seenFromFront(g: BufferGeometry, view: (p: Point) => Point, shade: "x" | "y", own: (i: number) => boolean = () => true) {
  const p = g.getAttribute("position"), c = g.getAttribute("color"), index = g.index!;
  const seen = new Map<string, [depth: number, tone: number]>();
  for (let t = 0; t < index.count; t += 3) {
    const ids = [index.getX(t), index.getX(t + 1), index.getX(t + 2)] as const;
    if (!own(ids[0])) continue;
    const [a, b, d] = ids.map((i) => view([p.getX(i), p.getY(i), p.getZ(i)])) as [Point, Point, Point];
    const [sa, sb, sd] = ids.map((i) => shade === "x" ? c.getX(i) : c.getY(i)) as Point;
    const area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let x = Math.ceil(Math.min(a[0], b[0], d[0]) / step); x * step <= Math.max(a[0], b[0], d[0]); x++) {
      for (let y = Math.ceil(Math.min(a[1], b[1], d[1]) / step); y * step <= Math.max(a[1], b[1], d[1]); y++) {
        const dx = x * step - a[0], dy = y * step - a[1];
        const v = (dx * (d[1] - a[1]) - (d[0] - a[0]) * dy) / area, w = ((b[0] - a[0]) * dy - dx * (b[1] - a[1])) / area;
        if (v < 0 || w < 0 || v + w > 1) continue;
        const depth = a[2] + v * (b[2] - a[2]) + w * (d[2] - a[2]), key = `${x},${y}`;
        if (depth > (seen.get(key)?.[0] ?? -Infinity)) seen.set(key, [depth, tone(sa + v * (sb - sa) + w * (sd - sa))]);
      }
    }
  }
  expect(seen.size).toBeGreaterThan(2000);
  return [...seen.values()].reduce((sum, [, t]) => sum + t, 0) / seen.size;
}

it.each([
  { building: "deutscher-dom-near", site: "german-gable", phone: "tower-gables-phone", front: ([x, y, z]: Point): Point => [x, y, -z] },
  { building: "franzoesischer-dom-near", site: "french-gable", phone: "tower-gables-phone", front: ([x, y, z]: Point): Point => [x, y, z] },
  { building: "konzerthaus-near", site: "gable", phone: "portico-phone", front: ([x, y, z]: Point): Point => [z, y, x] },
])("keeps the $site equally bright at every distance and on the phone", async ({ building, site, phone, front }) => {
  const [[base], levels, phones] = await Promise.all([meshes(building), meshes("portico-" + site), meshes(phone)]);
  const casts = base!.userData["casts"] as readonly (readonly [string, ...number[]])[];
  const id = casts.findIndex(([name]) => name === site), m = casts[id]!.slice(1) as number[];
  const placed = ([x, y, z]: Point) => front([
    m[0]! * x + m[1]! * y + m[2]! * z + m[3]!, m[8]! * x + m[9]! * y + m[10]! * z + m[11]!, -(m[4]! * x + m[5]! * y + m[6]! * z + m[7]!)]);
  const level = (name: string, from = levels) => {
    // The phone file is packed small and keeps its size in the scale of the mesh.
    const { geometry, position: o, scale: s } = from.find((mesh) => mesh.name === name)!;
    return seenFromFront(geometry, ([x, y, z]) => placed([x * s.x + o.x, y * s.y + o.y, z * s.z + o.z]), "x");
  };
  const near = level(site + "-near"), color = base!.geometry.getAttribute("color");
  expect(near).toBeGreaterThan(.7);
  const others = {
    coarse: seenFromFront(base!.geometry, front, "y", (i) => Math.round(color.getW(i) * 255) === id),
    phone: level(site, phones),
  };
  for (const [name, shade] of Object.entries(others)) expect(Math.abs(shade - near), `${name} against near`).toBeLessThan(.012);
});

it.each(["deutscher-dom-near", "franzoesischer-dom-near"])("gives the reliefs on the walls of %s the sky of their wall from foot to head", async (building) => {
  const [base] = await meshes(building), c = base!.geometry.getAttribute("color"), p = base!.geometry.getAttribute("position");
  const sites = new Map<number, { sky: number[]; top: number }>();
  for (let i = 0; i < c.count; i++) {
    const id = Math.round(c.getW(i) * 255);
    // The sculpted gable carries its own baked hollows.
    if (Math.round(c.getX(i) * 255) !== 13 || id === 255 || Math.round(c.getZ(i) * 255) === 248) continue;
    const site = sites.get(id) ?? { sky: [], top: 0 };
    site.sky.push(c.getY(i));
    site.top = Math.max(site.top, p.getY(i));
    sites.set(id, site);
  }
  // The figures low down stand inside real niches and stay in their shade.
  const walls = [...sites.values()].filter(({ top }) => top > 8.2);
  expect(walls.length).toBeGreaterThan(10);
  for (const { sky } of walls) expect(Math.min(...sky)).toBeGreaterThan(.4);
});

it.each([
  { building: "deutscher-dom-near", site: "german-gable", out: [0, 0, -1] },
  { building: "franzoesischer-dom-near", site: "french-gable", out: [0, 0, 1] },
  { building: "konzerthaus-near", site: "gable", out: [1, 0, 0] },
])("changes the shape of the $site only inside a fade on the way from 60 m to 1 m", async ({ building, site, out }) => {
  const [base] = await meshes(building), casts = base!.userData["casts"] as readonly (readonly [string, ...number[]])[];
  const place = casts.find(([name]) => name === site)!;
  const slot = building.startsWith("konzerthaus") ? 255 : 248;
  const levels = portrait(site, await meshes("portico-" + site)).levels;
  const { geometry, select } = fittedCarvings(base!.geometry, [...casts], new Map(), new Map([[site, { levels, slot: slot - portraitSeed }]]));
  const front = new Vector3(place[4], place[12]! + 2, -place[8]!), c = geometry.getAttribute("color");
  const shape = (metres: number) => {
    select(front.clone().addScaledVector(new Vector3(...out), metres));
    let corners = 0;
    for (let j = 0; j < Math.min(geometry.drawRange.count, geometry.index!.count); j++) if (Math.round(c.getZ(geometry.index!.getX(j)) * 255) === slot) corners++;
    return corners;
  };
  const close = shape(20);
  expect(close / 3).toBeGreaterThan(5000);
  for (let metres = 60; metres >= 1; metres--) {
    // Before the fade starts only the simple shape is drawn, and from there on one and the same close shape.
    if (metres > gableFade[1] + 1) expect(shape(metres), `${metres} m`).toBe(0);
    else if (metres < gableFade[1] - 1) expect(shape(metres), `${metres} m`).toBe(close);
  }
});

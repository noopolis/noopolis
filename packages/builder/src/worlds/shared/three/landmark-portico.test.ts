import { Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { beforeAll, expect, it } from "vitest";
import { loadLandmarkFile } from "#landmark-models";
import { STONE_FINISHES, stoneFragmentShader, stoneVertexShader } from "./landmark-stone-shader.ts";

interface Corner { x: number; y: number; z: number; seed: number }
const parts = new Map<string, Corner[]>();
let tint: number[];

beforeAll(async () => {
  const bytes = (await loadLandmarkFile("konzerthaus-near"))!;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  const hall = scene.getObjectByName("Stone_konzerthaus") as Mesh;
  tint = hall.userData["tint"] as number[];
  const p = hall.geometry.getAttribute("position"), color = hall.geometry.getAttribute("color");
  for (let i = 0; i < p.count; i++) {
    const kind = STONE_FINISHES[Math.round(color.getX(i) * 255)]![0];
    if (!parts.has(kind)) parts.set(kind, []);
    parts.get(kind)!.push({ x: p.getX(i), y: p.getY(i), z: p.getZ(i), seed: Math.round(color.getZ(i) * 255) });
  }
});
const corners = (kind: string) => parts.get(kind) ?? [];

it("keeps the light sandstone and a grey green patina even on vertical bronze", () => {
  expect(tint[0]).toBeGreaterThan(.8);
  expect(tint[0]).toBeGreaterThan(tint[2]!);
  const [, r, g, b] = STONE_FINISHES.find(([name]) => name === "verdigris")!;
  expect(r).toBeGreaterThan(.42);
  expect(g - r).toBeGreaterThan(.01);
  expect(g - r).toBeLessThan(.05);
  expect(g - b).toBeLessThan(.04);
  expect(stoneFragmentShader).toContain("smoothstep(-.86,-.12,n.y)");
  expect(stoneFragmentShader).toContain("vKind.z==255&&vOwn.y<5.5");
  expect(stoneFragmentShader).toContain("ink*vec3(.21,.195,.16)*daylightGain*(1.-direct)*(1.-nightGlow)");
});

it("cuts 24 flutes in each of the six shafts with a smooth change to mapped normals", () => {
  for (let i = 0; i < 6; i++) {
    const centre = .6 + (i - 2.5) * 5.08;
    const ring = corners("flute").filter(p => Math.abs(p.z - centre) < .75 && Math.abs(p.y - 5.5) < .02);
    const grooves = new Set(ring.filter(p => p.seed % 2).map(p => Math.round(Math.atan2(p.z - centre, p.x - 28.85) * 12 / Math.PI)));
    expect(grooves.size).toBe(24);
  }
  expect(stoneVertexShader).toContain("smoothstep(22.,25.");
  expect(stoneFragmentShader).toContain("fluteNormal");
});

it("places the lettering only on the front frieze", () => {
  const face = corners("frieze");
  expect(face.length).toBeGreaterThanOrEqual(4);
  expect(face.every(p => Math.abs(p.x - 29.62) < .002 && p.y > 17.83 && p.y < 18.64)).toBe(true);
});

it("keeps all 27 granite nosings and slopes both copings down to the square", () => {
  const steps = corners("granite");
  for (let k = 0; k < 27; k++) {
    // At the overhang, the two edges of the 36 mm lip must run the full width.
    const nose = steps.filter(p => Math.abs(p.x - (29.926 + .33 * k)) < .001);
    for (const drop of [.012, .048]) {
      const row = nose.filter(p => Math.abs(p.y - (4.7 - 4.7 * k / 27 - drop)) < .001);
      expect(Math.max(...row.map(p => p.z)) - Math.min(...row.map(p => p.z))).toBeCloseTo(22.7, 2);
    }
  }
  for (const sign of [-1, 1]) {
    const rail = corners("coping").filter(p => (p.z - .6) * sign > 10);
    for (const [end, height] of [[29.9, 4.7], [38.48, 0]] as const) {
      const ys = rail.filter(p => Math.abs(p.x - end) < .001).map(p => p.y);
      expect(Math.max(...ys)).toBeCloseTo(height + .325, 3);
      expect(Math.min(...ys)).toBeCloseTo(Math.max(height - .04, 0), 3);
    }
  }
});

it("gives each glazed bay four corners with a grid anchored to its own opening", () => {
  const panes = corners("sash");
  expect(panes.length).toBe(174 * 4);
  expect(new Set(panes.map(p => p.seed % 4))).toEqual(new Set([0, 1, 2, 3]));
  expect(stoneFragmentShader).toContain("reflectedSquare");
  expect(stoneFragmentShader).toContain("mix(interior,reflected");
  expect(stoneFragmentShader).toContain(".334+.47*rim");
  expect(stoneFragmentShader).toContain("lamp=mix(.041+.021*vCastUV.y");
});

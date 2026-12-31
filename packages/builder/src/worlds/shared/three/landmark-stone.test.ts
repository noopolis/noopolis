import { readFileSync } from "node:fs";
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial, RawShaderMaterial } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { loadLandmarkFile } from "#landmark-models";
import type { CityUniforms } from "./person-glb-light.ts";
import type { SceneLighting } from "./scene-frame.ts";
import { dressStone, isStoneModel } from "./landmark-stone.ts";
import { FLOOD_BANDS, STONE_FINISHES, stoneFragmentShader } from "./landmark-stone-shader.ts";

const FILES = ["franzoesischer-dom-near", "deutscher-dom-near", "konzerthaus-near"];
interface Doc {
  nodes: { name: string; extras?: { flood?: number[][]; tint?: number[] } }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { count: number }[];
  images?: unknown[];
}
async function read(id: string): Promise<{ bytes: number; doc: Doc }> {
  const file = (await loadLandmarkFile(id))!, view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  return { bytes: file.byteLength, doc: JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + view.getUint32(12, true)))) as Doc };
}
function model(extras: Record<string, unknown> = {}): Group {
  const box = new BoxGeometry(), scene = new Group(), group = new Group();
  box.setAttribute("color", new BufferAttribute(new Uint8Array(box.getAttribute("position").count * 4).fill(255), 4, true));
  Object.assign(group, { name: "Stone_test", userData: extras });
  return scene.add(group.add(new Mesh(box, new MeshStandardMaterial())));
}

describe("the stone landmarks", () => {
  it("are one mesh each without a picture, and all three cost less than the Hauptbahnhof", async () => {
    let bytes = 0, triangles = 0;
    for (const id of FILES) {
      const { bytes: size, doc } = await read(id), parts = doc.meshes.flatMap(({ primitives }) => primitives);
      expect(parts, id).toHaveLength(1);
      expect(doc.images ?? [], id).toEqual([]);
      expect(Object.keys(parts[0]!.attributes).sort(), id).toEqual(["COLOR_0", "NORMAL", "POSITION"]);
      const { extras } = doc.nodes.find(({ name }) => name.startsWith("Stone_"))!;
      expect(extras?.flood?.length, id).toBeLessThanOrEqual(FLOOD_BANDS);
      expect(extras?.tint, id).toHaveLength(3);
      bytes += size;
      triangles += doc.accessors[parts[0]!.indices]!.count / 3;
    }
    expect(bytes).toBeLessThan(2_400_000);
    expect(triangles).toBeLessThan(206_828);
  });

  it("cuts the iron between the posts and keeps the fountain details on each side", async () => {
    const data = (await loadLandmarkFile("konzerthaus-near"))!;
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const { scene } = await loader.parseAsync(Uint8Array.from(data).buffer, "");
    const mesh = scene.getObjectByName("Stone_konzerthaus") as Mesh;
    const { index, attributes } = mesh.geometry;
    const colors = attributes["color"]!, p = attributes["position"]!;
    const kind = (k: number) => STONE_FINISHES[Math.round(colors.getX(k) * 255)]![0];
    const sides = (name: string) => {
      const turns = new Set<number>();
      for (let k = 0; k < p.count; k++) if (kind(k) === name) {
        const angle = Math.atan2(.6 - p.getZ(k), p.getX(k) - 54.5);
        turns.add((Math.round(angle * 2 / Math.PI) + 4) % 4);
      }
      return turns.size;
    };
    expect(sides("mask")).toBe(4);
    expect(sides("tablet")).toBe(4);
    const tops = new Set<number>();
    for (let k = 0; k < p.count; k++) {
      if (kind(k) === "veined" && attributes["normal"]!.getY(k) > .999) tops.add(Math.round(p.getY(k) * 1000));
    }
    expect([...tops].sort((a, b) => a - b)).toEqual([280, 440, 600, 760, 920, 1075]);
    const dressing = await dressStone(scene, {} as CityUniforms);
    const proxy = dressing.shadows![0]!.proxy.geometry;
    expect(index!.count - proxy.drawRange.count).toBe(24 * 2 * 6);
    let solidPanels = 0;
    for (let i = 0; i < proxy.drawRange.count; i += 3) {
      if (kind(proxy.index!.getX(i)) === "grille") solidPanels++;
    }
    expect(solidPanels).toBe(0);
    expect(stoneFragmentShader).toContain("if(iron&&centre<.25)discard");
  });

  it("lights the drum more than its copper cap and keeps the upper hall lit", async () => {
    for (const id of FILES) {
      const { doc } = await read(id), { extras } = doc.nodes.find(({ name }) => name.startsWith("Stone_"))!;
      const bands = extras!.flood!;
      const strength = (h: number) => bands.reduce((sum, [bottom, top, power, fall]) =>
        sum + (bottom! <= h && h < top! ? power! * Math.exp(-(h - bottom!) * fall!) : 0), 0);
      expect(strength(0)).toBeGreaterThan(.5);
      if (id.includes("dom")) {
        expect(strength(24)).toBeGreaterThan(.3);
        expect(strength(27)).toBeLessThan(1.95);
        expect(strength(32)).toBeGreaterThan(1.5);
        expect(strength(50)).toBeLessThan(strength(32) * .1);
      } else {
        expect(strength(25)).toBeGreaterThan(1.2);
        expect(strength(2)).toBeLessThan(strength(8) * .3);
      }
    }
  });

  it("carves two different figures and a low scene around the tall centre, sampling the shade behind them", async () => {
    const data = (await loadLandmarkFile("franzoesischer-dom-near"))!;
    await MeshoptDecoder.ready;
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const { scene } = await loader.parseAsync(Uint8Array.from(data).buffer, "");
    const mesh = scene.getObjectByProperty("isMesh", true) as Mesh;
    const position = mesh.geometry.getAttribute("position"), color = mesh.geometry.getAttribute("color");
    const samples = (material: string, test: (x: number, y: number, z: number) => boolean) => {
      const result = [], kind = STONE_FINISHES.findIndex(([name]) => name === material);
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        if (Math.round(color.getX(i) * 255) === kind && test(x, y, z)) result.push({ x, y, z, sky: color.getY(i) });
      }
      return result;
    };
    const niche = (side: number) => samples("relief", (x, y, z) => x > 16 && x < 18 && y < 6 && Math.abs(z - side * 9.25) < 1);
    const book = niche(1), cloak = niche(-1);
    for (const figure of [book, cloak]) {
      expect(Math.min(...figure.map(({ x }) => x))).toBeGreaterThanOrEqual(16.54);
      expect(figure.length).toBeGreaterThan(950);
      expect(figure.filter(({ y }) => y > 5.25).length).toBeGreaterThan(200);
      expect(Math.min(...figure.map(({ y }) => y))).toBeCloseTo(2.75, 2);
    }
    // Separate seeds identify the seven reliefs. Coincident face corners share an edge even with different normals.
    const feet = new Map<number, number>(), sides = new Map<string, number>();
    const indices = mesh.geometry.index!, relief = STONE_FINISHES.findIndex(([name]) => name === "relief");
    const corner = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].join(",");
    for (let k = 0; k < indices.count; k += 3) {
      const i = indices.getX(k), x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (Math.round(color.getX(i) * 255) !== relief) continue;
      const gable = x > 19.3 && y > 15.5 && y < 20;
      if (!gable && !(x > 16 && y > 2.5 && y < 6.5 && Math.abs(z) < 10.3)) continue;
      for (let j = 0; j < 3; j++) {
        const a = indices.getX(k + j), b = indices.getX(k + (j + 1) % 3), seed = color.getZ(a);
        if (gable) feet.set(seed, Math.min(feet.get(seed) ?? Infinity, position.getY(a)));
        const edge = [corner(a), corner(b)].sort().join("/");
        sides.set(edge, (sides.get(edge) ?? 0) + 1);
      }
    }
    expect(feet.size).toBe(7);
    for (const foot of feet.values()) expect(foot).toBeCloseTo(15.75, 3);
    expect([...sides.values()].filter((count) => count === 1)).toHaveLength(0);
    const reach = (points: typeof book) => Math.max(...points.map(({ x }) => x));
    expect(reach(book)).toBeGreaterThan(reach(cloak) + .025);
    const top = (near: boolean) => Math.max(...samples("relief", (x, y, z) =>
      x > 19.6 && y > 15.8 && y < 21 && (near ? Math.abs(z) < 1.6 : Math.abs(z) > 4.4)).map(({ y }) => y));
    expect(top(true) - top(false)).toBeGreaterThan(1.1);
    const field = samples("plaster", (x, y) => x > 19.6 && y > 15.8 && y < 21);
    expect(field.length).toBeGreaterThan(40);
    const median = (points: typeof field) => points.sort((a, b) => a.sky - b.sky)[Math.floor(points.length / 2)]!.sky;
    const back = samples("stone", (x, y, z) => Math.abs(x - 11.6) < .1 && y > 10 && y < 14 && Math.abs(z) < 5.5);
    expect(median(back)).toBeLessThan(.21);
    expect(median(field)).toBeGreaterThan(median(back) * 2.5);
  });

  it("defers the model catalogue until a landmark requests a file", () => {
    const source = readFileSync(new URL("./landmark-glb-layer.ts", import.meta.url), "utf8");
    expect(source).not.toContain('from "#landmark-models"');
    expect(source).toContain('await import("#landmark-models")');
  });

  it("loads the stone shader only when dressing a stone model", () => {
    const source = readFileSync(new URL("./landmark-stone.ts", import.meta.url), "utf8");
    expect(source).toMatch(/async function dressStone[^}]*?\{[^;]*await import\("\.\/landmark-stone-shader\.ts"\)/);
    expect(source).not.toContain('from "./landmark-stone-shader.ts"');
  });

  it("number their finishes as the model scripts do", () => {
    const script = readFileSync(new URL("../../../../blender/masonry_mesh.py", import.meta.url), "utf8");
    const names = /enumerate\(\(([^)]*)\)\)/.exec(script)![1]!.match(/\w+/g);
    expect(STONE_FINISHES.map(([name]) => name)).toEqual(names);
    expect(stoneFragmentShader).toContain(`PAINT[${STONE_FINISHES.length}]`);
  });

  it("change to their night program once the field of the street lamps is there", async () => {
    const city = { lampField: { value: null } } as unknown as CityUniforms, scene = model({ flood: [[1, 2, 3, 4]], tint: [.8, .7, .6] });
    expect(isStoneModel(scene)).toBe(true);
    const dressing = await dressStone(scene, city), mesh = scene.children[0]!.children[0] as Mesh, day = mesh.material as RawShaderMaterial;
    dressing.sync({} as SceneLighting, 0);
    expect(mesh.material).toBe(day);
    expect(day.defines["NIGHT_LAMPS"]).toBeUndefined();
    expect([...day.uniforms["floodBands"]!.value as Float32Array].slice(0, 5)).toEqual([1, 2, 3, 4, 0]);
    expect(day.uniforms["stoneTint"]!.value).toEqual([.8, .7, .6]);
    city["lampField"]!.value = {} as never;
    dressing.sync({} as SceneLighting, 0);
    const night = mesh.material as RawShaderMaterial;
    expect(night.defines["NIGHT_LAMPS"]).toBe(1);
    expect(dressing.materials).toEqual([day, night]);
    expect(dressing.shadows).toHaveLength(1);
    expect(dressing.ownLight).toBe(true);
  });
});

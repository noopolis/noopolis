import { readFileSync } from "node:fs";
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial, RawShaderMaterial } from "three";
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

  it("number their finishes as the model scripts do", () => {
    const script = readFileSync(new URL("../../../../blender/masonry_mesh.py", import.meta.url), "utf8");
    const names = /enumerate\(\(([^)]*)\)\)/.exec(script)![1]!.match(/\w+/g);
    expect(STONE_FINISHES.map(([name]) => name)).toEqual(names);
    expect(stoneFragmentShader).toContain(`PAINT[${STONE_FINISHES.length}]`);
  });

  it("change to their night program once the field of the street lamps is there", () => {
    const city = { lampField: { value: null } } as unknown as CityUniforms, scene = model({ flood: [[1, 2, 3, 4]], tint: [.8, .7, .6] });
    expect(isStoneModel(scene)).toBe(true);
    const dressing = dressStone(scene, city), mesh = scene.children[0]!.children[0] as Mesh, day = mesh.material as RawShaderMaterial;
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

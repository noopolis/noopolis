import { Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { expect, it } from "vitest";
import { loadLandmarkFile } from "#landmark-models";
import { fittedCarvings } from "./landmark-carvings.ts";
import { portrait, type Portrait } from "./landmark-portraits.ts";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(() => ({ name: "noImages", loadMaterial: async () => new MeshStandardMaterial() }));
async function read(id: string) {
  const data = (await loadLandmarkFile(id))!;
  const { scene, parser } = await loader.parseAsync(Uint8Array.from(data).buffer, "");
  const meshes = scene.children.filter((m): m is Mesh => m instanceof Mesh);
  return { meshes, parser, bytes: data.byteLength };
}

it("fits all three resolutions, keeps the combined rider alone, and uses the old silhouettes beyond the fade", async () => {
  const library = (await read("stone-casts-near")).meshes;
  const poses = new Map(library.map(m => [m.name, m.geometry])), portraits = new Map<string, Portrait>();
  for (const [name, height] of [["poet", 2.95], ["panther", 3.08], ["lyre", 1.66]] as const) {
    const { meshes, parser, bytes } = await read("portico-" + name);
    expect(bytes).toBeLessThan(900000);
    expect(parser.json.images).toHaveLength(1);
    const group = portrait(name, meshes, new Texture());
    portraits.set(name, group);
    for (const [i, level] of group.levels.entries()) {
      expect(level.index!.count / 3).toBeLessThanOrEqual([25000, 6000, 1200][i]!);
      level.computeBoundingBox();
      const bounds = level.boundingBox!;
      expect(Math.abs(bounds.min.y)).toBeLessThan(.005);
      expect(Math.abs(bounds.max.y - height)).toBeLessThan(.025);
      if (i !== 2) expect(level.getAttribute("tangent").count).toBe(level.getAttribute("position").count);
    }
  }
  const hall = (await read("konzerthaus-near")).meshes[0]!;
  const sites = hall.userData["casts"] as Parameters<typeof fittedCarvings>[1];
  const { geometry, select } = fittedCarvings(hall.geometry, sites, poses, portraits);
  const c = geometry.getAttribute("color"), p = geometry.getAttribute("position");
  const rider = sites.findIndex(([name]) => name === "harp");
  const old = hall.geometry.getAttribute("color");
  const oldRider = Array.from({ length: old.count }, (_, i) => i).find(i => Math.round(old.getW(i) * 255) === rider)!;
  for (const [name, group] of portraits) {
    const centre = new Vector3().setFromMatrixPosition(group.place);
    for (const [i, distance] of [3, 16, 27, 38].entries()) {
      select(centre.clone().add(new Vector3(distance, 0, 0)));
      let count = 0, low = Infinity;
      for (let j = 0; j < geometry.drawRange.count; j++) {
        const k = geometry.index!.getX(j), seed = Math.round(c.getZ(k) * 255);
        if (seed === 251 + group.slot) {
          count++;
          low = Math.min(low, p.getY(k));
        }
        if (name === "panther" && p.getX(k) > 33 && p.getX(k) < 39 && p.getZ(k) > 11 && seed < 251) {
          expect(seed).not.toBe(Math.round(old.getZ(oldRider) * 255));
        }
      }
      expect(count, name + distance).toBe(group.levels[i]?.index!.count ?? 0);
      if (count) expect(low).toBeCloseTo(centre.y, 2);
    }
  }
  select(undefined);
  expect(hall.geometry.drawRange.count).toBe(Infinity);
  expect(geometry.drawRange.count).toBe(0);
});

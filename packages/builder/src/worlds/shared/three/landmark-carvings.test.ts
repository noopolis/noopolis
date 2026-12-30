import { PNG } from "pngjs";
import { Mesh, MeshStandardMaterial, RawShaderMaterial, Texture, type BufferGeometry } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it, vi } from "vitest";
import { loadLandmarkFile } from "#landmark-models";
import { fittedCarvings, nearbyCarvings } from "./landmark-carvings.ts";
import { ionicCarving } from "./landmark-ionic.ts";
import { portrait, type Portrait } from "./landmark-portraits.ts";
import { STONE_FINISHES, stoneFragmentShader, stoneVertexShader } from "./landmark-stone-shader.ts";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// The packed image is decoded below, independently of any browser image loader.
loader.register(() => ({ name: "cast", loadMaterial: async () => new MeshStandardMaterial() }));
async function read(id: string, tier = "near") {
  const bytes = (await loadLandmarkFile(id + "-" + tier))!;
  const { scene, parser } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  return { bytes, scene, parser };
}
async function library(hall = false) {
  const { scene } = await read("stone-casts");
  const poses = new Map<string, BufferGeometry>();
  for (const mesh of scene.children) if (mesh instanceof Mesh) poses.set(mesh.name, mesh.geometry);
  const portraits = new Map<string, Portrait>();
  if (hall) for (const name of ["poet", "lyre", "drama", "tablet", "scroll", "panther", "lion", "gable", "french-gable", "german-gable"]) {
    const { scene } = await read("portico", name);
    portraits.set(name, portrait(name, scene.children.filter((m): m is Mesh => m instanceof Mesh), new Texture()));
  }
  return { poses, normal: new Texture(), portraits };
}

describe("carved people", () => {
  it("keeps independent poses and an embossed normal map in one optional file", async () => {
    const { bytes, parser } = await read("stone-casts");
    expect(bytes.byteLength).toBeLessThan(2_000_000);
    const { images, materials } = parser.json;
    expect(images).toHaveLength(1);
    expect(materials[0].normalTexture.index).toBe(0);
    const pixels = PNG.sync.read(Buffer.from(await parser.getDependency("bufferView", images[0].bufferView)));
    const { poses } = await library();
    expect([...poses.keys()].sort()).toEqual([
      "apollo", "book", "griffin", "mantle", "raised", "reaching", "reader", "resting", "rider", "seated",
    ]);
    const tiles = new Set<number>();
    for (const [name, shape] of poses) {
      expect(shape.index!.count / 3, name).toBeGreaterThanOrEqual(1200);
      expect(shape.index!.count / 3, name).toBeLessThan(2501);
      const uv = shape.getAttribute("uv"), t = shape.getAttribute("tangent");
      expect(t.itemSize).toBe(4);
      const light = shape.getAttribute("color");
      const openness = Array.from({ length: light.count }, (_, i) => light.getX(i));
      expect(Math.min(...openness), name).toBeLessThan(.78);
      expect(Math.max(...openness), name).toBeGreaterThan(.95);
      const faces = new Set<number>();
      let cuts = 0, good = 0;
      for (let k = 0; k < uv.count; k++) {
        const x = Math.floor(pixels.width * uv.getX(k)), y = Math.floor(pixels.height * uv.getY(k));
        faces.add(Math.floor(x / 256) + pixels.width / 256 * Math.floor(y / 256));
        const first = 4 * (y * pixels.width + x);
        if (Math.abs(t.getW(k)) > .99) good++;
        if (Math.abs(pixels.data[first]! - 128) + Math.abs(pixels.data[first + 1]! - 128) > 24) cuts++;
      }
      expect(good, name).toBe(uv.count);
      expect(cuts / uv.count, name).toBeGreaterThan(.1);
      expect(faces.size).toBe(1);
      for (const tile of faces) tiles.add(tile);
    }
    expect(tiles.size).toBe(poses.size);
    expect(stoneVertexShader).toContain("tangent:vec4(0.)");
    expect(stoneFragmentShader).toContain("texture(castNormal,vCastUV)");
    expect(stoneFragmentShader).toContain("mat3(T,B,own)*relief");
  });

  it("replaces whole silhouettes with closed figures on the same ledges and preserves their stone and sky light", async () => {
    const { poses, portraits } = await library(true);
    const capital = ionicCarving();
    for (const name of ["franzoesischer-dom", "deutscher-dom", "konzerthaus"]) {
      const mesh = (await read(name)).scene.children[0] as Mesh;
      const sites = mesh.userData["casts"] as Parameters<typeof fittedCarvings>[1];
      expect(sites.length).toBeGreaterThan(45);
      const base = mesh.geometry, proxy = base.getAttribute("color");
      const original = Array.from({ length: proxy.count }, (_, i) => Math.round(proxy.getW(i) * 255));
      const { geometry, stop, capitals } = fittedCarvings(base, sites, poses, portraits);
      const p = geometry.getAttribute("position"), color = geometry.getAttribute("color");
      const old = base.index!, src = base.getAttribute("position"), low = sites.map(() => Infinity), kind = sites.map(() => -1);
      let failures = 0;
      for (let i = 0; i < old.count; i++) {
        const j = old.getX(i), id = original[j]!;
        if (Math.round(proxy.getW(j) * 255) !== (sites[id]?.[0] === "ionic" ? 255 : id)) failures++;
        if ((id === 255) !== (i < stop)) failures++;
        if (id === 255) continue;
        low[id] = Math.min(low[id]!, src.getY(j));
        kind[id] = proxy.getX(j);
      }
      if (name === "konzerthaus") {
        expect(capitals).toBeDefined();
        expect(capitals!.places).toHaveLength(6);
        expect(capitals!.geometry.getAttribute("position").count).toBe(capital.getAttribute("position").count);
        capitals!.geometry.computeBoundingBox();
        const capMinY = capitals!.geometry.boundingBox!.min.y;
        for (const place of capitals!.places) expect(place.offset[1] + capMinY).toBeCloseTo(16.257 + .3168 - .277, 3);
      } else {
        expect(capitals).toBeUndefined();
      }
      let start = 0, niches = 0;
      for (const [id, [pose]] of sites.entries()) {
        if (pose === "ionic") continue;
        const levels = portraits.get(pose)?.levels ?? [poses.get(pose)!];
        const end = start + levels.reduce((sum, level) => sum + level.getAttribute("position").count, 0);
        let foot = Infinity, depth = Infinity, sky = 0;
        for (let i = start; i < end; i++) {
          foot = Math.min(foot, p.getY(i));
          depth = Math.min(depth, p.getX(i));
          sky += color.getY(i);
          if (color.getX(i) !== kind[id] || Math.round(color.getW(i) * 255) !== 254) failures++;
        }
        expect(foot, name + pose).toBeCloseTo(low[id]!, 3);
        expect(sky).toBeGreaterThan(0);
        if (name === "franzoesischer-dom" && (pose === "reader" || pose === "mantle") && sites[id]![4]! > 16 && sites[id]![12]! < 3) {
          expect(foot).toBeCloseTo(2.75, 3);
          expect(depth).toBeGreaterThanOrEqual(16.54);
          niches++;
        }
        start = end;
      }
      expect(niches).toBe(name === "franzoesischer-dom" ? 2 : 0);
      expect(start).toBe(p.count);
      expect(failures).toBe(0);
    }
  });

  it("leaves shadows and distant silhouettes in place while loading, when leaving and after disposal", async () => {
    const kit = await library();
    const load = vi.fn(async () => kit);
    const mesh = (await read("franzoesischer-dom")).scene.children[0] as Mesh;
    const eye = [0, 0, 0, 1], textures: Texture[] = [];
    const mat = new RawShaderMaterial({ uniforms: { castNormal: { value: null } } });
    mesh.matrixWorld.makeTranslation(50, 0, 0);
    const sync = nearbyCarvings(mesh, { viewEye: { value: eye } }, [mat], textures, load)!;
    sync();
    eye[3] = 0;
    eye[0] = 50;
    sync();
    expect(load).not.toHaveBeenCalled();
    eye[3] = 1;
    sync();
    sync();
    expect(mesh.geometry.drawRange.count).toBe(Infinity);
    expect(load).toHaveBeenCalledOnce();
    await load.mock.results[0]!.value;
    sync();
    expect(mesh.children[0]!.visible).toBe(true);
    // The silhouettes and fixed stone shared a draw before the library arrived.
    // Upload the reordered front of that buffer as well as the visible silhouettes.
    const ranges = mesh.geometry.index!.updateRanges;
    expect(ranges[0]?.start).toBe(0);
    expect(ranges.reduce((n, r) => n + r.count, 0)).toBe(mesh.geometry.drawRange.count);
    expect(mesh.geometry.drawRange.count).toBeLessThan(mesh.geometry.index!.count);
    expect(textures).toHaveLength(1);
    expect(mat.uniforms["castNormal"]!.value.source).toBe(kit.normal.source);
    eye[0] = 0;
    sync();
    expect(mesh.children[0]!.visible).toBe(false);
    expect(mesh.geometry.drawRange.count).toBe(Infinity);
    const other = (await read("deutscher-dom")).scene.children[0] as Mesh;
    nearbyCarvings(other, { viewEye: { value: eye } }, [mat], textures, load)!();
    other.geometry.dispose();
    await load.mock.results[1]!.value;
    expect(other.children).toHaveLength(0);
    expect(textures).toHaveLength(1);
  });

  it("switches at the detached monument in metres, independent of the building origin", async () => {
    const kit = await library(true), load = vi.fn(async () => kit);
    const mesh = (await read("konzerthaus")).scene.children[0] as Mesh;
    const portraits = new Set(["poet", "lyre", "drama", "scroll", "tablet"]);
    const places = mesh.userData["casts"] as [string, ...number[]][];
    const fountain = places.filter(([name]) => portraits.has(name));
    expect(fountain.map(([name]) => name).sort()).toEqual([...portraits].sort());
    expect(fountain.every(site => site[4]! > 52)).toBe(true);
    const eye = [0, 1.6, .6, 1];
    mesh.matrixWorld.makeScale(.416, .416, .416);
    const mat = new RawShaderMaterial({ uniforms: { castNormal: { value: null }, castEye: { value: null } } });
    const sync = nearbyCarvings(mesh, { viewEye: { value: eye } }, [mat], [], load)!;
    eye[0] = (54.5 + 36) * .416;
    sync();
    expect(load).not.toHaveBeenCalled();
    eye[0] = (54.5 + 25) * .416;
    sync();
    await load.mock.results[0]!.value;
    sync();
    const figures = mesh.children[0] as Mesh;
    expect(figures.visible).toBe(true);
    // Looking from the east, the two west seats are already beyond 25 m.
    const count = [...portraits].reduce((n, k) => {
      const level = k === "scroll" || k === "tablet" ? 2 : 1;
      return n + kit.portraits.get(k)!.levels[level]!.index!.count;
    }, 0);
    expect(figures.geometry.drawRange.count).toBe(count);
    eye[0] = (54.5 + 35) * .416;
    sync();
    expect(figures.visible).toBe(false);
    expect(mesh.geometry.drawRange.count).toBe(Infinity);
    expect(stoneFragmentShader).toContain("smoothstep(26.,30.,length(castEye-vOwn))");
    expect((await read("stone-casts", "phone")).bytes.byteLength).toBeLessThan(1_500_000);
  });

  it("releases close meshes, shared capitals and normal maps past 80 m and reloads cleanly on return", async () => {
    const kit = await library(true);
    const load = vi.fn(async () => kit);
    const mesh = (await read("konzerthaus")).scene.children[0] as Mesh;
    const eye = [55, 2, 0, 1], textures: Texture[] = [];
    const mat = new RawShaderMaterial({ uniforms: { castNormal: { value: null }, castEye: { value: null }, castShift: { value: [0, 0, 0, -1] } } });
    const sync = nearbyCarvings(mesh, { viewEye: { value: eye } }, [mat], textures, load)!;
    sync();
    expect(load).toHaveBeenCalledTimes(1);
    await load.mock.results[0]!.value;
    sync();
    expect(mesh.children.length).toBe(7); // 1 close mesh + 6 shared capital meshes
    const closeGeo = (mesh.children[0] as Mesh).geometry;
    const capGeo = (mesh.children[1] as Mesh).geometry;
    expect(mesh.children.slice(1).every((m) => (m as Mesh).geometry === capGeo)).toBe(true);
    const disposed = { close: 0, cap: 0, tex: 0 };
    closeGeo.addEventListener("dispose", () => { disposed.close++; });
    capGeo.addEventListener("dispose", () => { disposed.cap++; });
    const beforeTex = [...textures];
    expect(beforeTex.length).toBe(9); // 8 portrait normals + 1 cast normal
    for (const tex of beforeTex) tex.addEventListener("dispose", () => { disposed.tex++; });

    // Move > 80 m away from every carving site on the building.
    eye[0] = 250;
    sync();
    expect(mesh.children).toHaveLength(0);
    expect(textures).toHaveLength(0);
    expect(mat.uniforms["castNormal"]!.value).toBeNull();
    expect(mesh.geometry.drawRange.count).toBe(Infinity);
    expect(disposed).toEqual({ close: 1, cap: 1, tex: 9 });

    // Return within 32 m and check that carvings and Ionic capitals reload cleanly.
    eye[0] = 30; eye[1] = 16.5; eye[2] = 3.14;
    sync();
    expect(load).toHaveBeenCalledTimes(2);
    await load.mock.results[1]!.value;
    sync();
    expect(mesh.children.length).toBe(7);
    expect(mesh.children.slice(1).some((m) => m.visible)).toBe(true);
    sync.release();
    expect(mesh.children).toHaveLength(0);
    expect(textures).toHaveLength(0);
  });

  it("loads only its own tower gable portrait into slot 0 and releases it past 80 m", async () => {
    const kit = await library(true);
    for (const [buildingId, group, portraitKey] of [
      ["franzoesischer-dom", "french", "french-gable"],
      ["deutscher-dom", "german", "german-gable"],
    ] as const) {
      const load = vi.fn(async () => ({
        poses: kit.poses,
        normal: new Texture(),
        portraits: new Map([[portraitKey, kit.portraits.get(portraitKey)!]]),
      }));
      const mesh = (await read(buildingId)).scene.children[0] as Mesh;
      const eye = [0, 14, 24, 1], textures: Texture[] = [];
      const mat = new RawShaderMaterial({ uniforms: { castNormal: { value: null }, castEye: { value: null }, castShift: { value: [0, 0, 0, -1] } } });
      const sync = nearbyCarvings(mesh, { viewEye: { value: eye } }, [mat], textures, load)!;
      sync();
      expect(load).toHaveBeenCalledWith(group);
      await load.mock.results[0]!.value;
      sync();
      expect(textures).toHaveLength(2); // 1 tower gable normal + 1 cast normal
      expect(mat.uniforms["portrait0"]?.value).toBe(kit.portraits.get(portraitKey)!.normal);
      expect(mat.uniforms["portrait1"]).toBeUndefined();
      eye[0] = 250;
      sync();
      expect(mesh.children).toHaveLength(0);
      expect(textures).toHaveLength(0);
      expect(mat.uniforms["portrait0"]?.value).toBeNull();
    }
  });

  it("cuts the free columns from the same grey stone as the facade", () => {
    const [, red, , blue] = STONE_FINISHES.find(([name]) => name === "column")!;
    expect(red - blue).toBeLessThan(.18);
  });
});

// From packages/builder: node --conditions=noopolis-source scripts/city-map-bake-tree-models.ts /path/to/ProcThreeTree
// The generator stays outside the app and its dependency graph. See trees/AGENTS.md for the pinned revision.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import { MeshoptDecoder } from "meshoptimizer";
import { readGlb, type GlbMesh } from "../src/worlds/shared/three/body-glb.ts";
import { TREE_FORMS, TREE_KINDS } from "../src/worlds/engines/street/layout/city-tree-species.ts";
import { TREE_VARIANTS } from "../src/worlds/engines/street/layout/city-tree-plan.ts";

// Minimal contract of the external, untyped generator. Use its own Mobile plan rather than a fixed ratio.
interface Attribute { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number }
interface Geometry { attributes: { position: Attribute; uv: Attribute; color: Attribute }; index: { array: Uint16Array | Uint32Array } }
interface Tree {
  name: string; recipe: { seed: number }; maps: { leaf: { albedo: { image: { data: Uint8Array } } } };
  dispose(): void;
}
interface GeneratorApi {
  createTree(recipe: { species: string; seed: number; resolution: number; barkResolution: number }): Tree;
  findSpecies(filter: { kind: string }): { name: string; botanicalName: string }[];
  planTreeLODs(tree: Tree, options: { profile: string; count: number; system: string }): { levels: [{ factor: number }] };
  createMeshLOD(tree: Tree, factor: number): {
    children: [{ geometry: Geometry }, { geometry: Geometry }]; stats: { triangles: number }; dispose(): void;
  };
}

if (!process.argv[2]) throw Error("Pass the local ProcThreeTree checkout");
const source = resolve(process.argv[2]);
const revision = "d3cfc7a03ee77707db04beb3019f503afd46ce6f";
if (execFileSync("git", ["-C", source, "rev-parse", "HEAD"], { encoding: "utf8" }).trim() !== revision)
  throw Error("Use ProcThreeTree " + revision);
const { createTree, findSpecies, createMeshLOD, planTreeLODs }: GeneratorApi = await import(pathToFileURL(join(source, "src/index.js")).href);
const species: Readonly<Record<string, string>> = { elm: "Ulmus americana", plane: "Platanus occidentalis", linden: "Tilia cordata", maple: "Acer saccharum", blossom: "Malus domestica" };
const dir = resolve("src/worlds/shared/three/trees");
const size = 128, seeds = [42, 137, 869];
const models = TREE_KINDS.filter(k => k !== "unknown");
const image = () => new PNG({ width: size, height: size, colorType: 2 });
const file = (kind: string) => join(dir, kind + ".glb");

// Shared GLB layout. Leaf fields store ambient shade and the two atlas coordinates. Keep sprays
// together when thinning the crown in spring. Write a .3 fork so cities can fit each trunk as usual.
function mobile(tree: Tree) {
  const plan = planTreeLODs(tree, { profile: "mobile", count: 1, system: "none" });
  const lod = createMeshLOD(tree, plan.levels[0].factor);
  const [{ geometry: wood }, { geometry: leaves }] = lod.children;
  let top = 0, reach = 0, fork = Infinity;
  for (const mesh of [wood, leaves]) {
    const p = mesh.attributes.position;
    for (let i = 0; i < p.count; i++) {
      top = Math.max(top, p.getY(i));
      reach = Math.max(reach, Math.hypot(p.getX(i), p.getZ(i)));
      if (mesh === leaves) fork = Math.min(fork, p.getY(i));
    }
  }
  const parts: [string, number[][], number[][], number[][]][] = [];
  function part(name: string, mesh: Geometry, keep: (corner: number) => boolean) {
    const positions: number[][] = [], fields: number[][] = [], triangles: number[][] = [], map = new Map<number, number>();
    const { position: p, color, uv } = mesh.attributes;
    function vertex(i: number) {
      if (map.has(i)) return map.get(i)!;
      const index = positions.length, y = p.getY(i);
      map.set(i, index);
      const h = y < fork ? .3 * y / fork : .3 + .7 * (y - fork) / (top - fork);
      positions.push([p.getX(i) * .52 / reach, h, p.getZ(i) * .52 / reach]);
      const light = Math.sqrt(color.getY(i));
      if (mesh === leaves) fields.push([(.39 + .55 * h + .42 * light) / 1.4, 0, uv.getX(i), uv.getY(i)]);
      else fields.push([(.63 + .49 * light) / 1.4, color.getX(i) > .67 ? 1 : 0, 0, 0]);
      return index;
    }
    const ids = mesh.index.array;
    for (let i = 0; i < ids.length; i += 3)
      if (keep(i)) triangles.push([vertex(ids[i]!), vertex(ids[i + 1]!), vertex(ids[i + 2]!)]);
    parts.push([name, positions, fields, triangles]);
  }
  part("wood", wood, () => true);
  part("leaf", leaves, i => i % 30 < 6);
  part("edge", leaves, i => i % 30 >= 6);
  console.log(tree.name, tree.recipe.seed, lod.stats.triangles, "triangles");
  lod.dispose();
  return parts;
}

function bake(kind: string) {
  const preset = findSpecies({ kind: "tree" }).find(s => s.botanicalName === species[kind]);
  if (!preset || seeds.length !== TREE_VARIANTS) throw Error("Missing tree recipe for " + kind);
  const leaf = image();
  const meshes = seeds.map((seed, index) => {
    const tree = createTree({ species: preset.name, seed, resolution: size, barkResolution: 256 });
    if (!index) {
      const { data } = tree.maps.leaf.albedo.image;
      for (let p = 0; p < data.length; p += 4) {
        leaf.data[p] = data[p + 3]!;
        leaf.data[p + 1] = data[p + 1]!;
        leaf.data[p + 3] = 255;
      }
    }
    const result = mobile(tree);
    tree.dispose();
    return [String(index), result];
  });
  const input = join(tmp, "mesh.json");
  writeFileSync(input, JSON.stringify(meshes));
  const writer = 'import sys,json; from body_glb import write_glb; write_glb(sys.argv[1],json.load(open(sys.argv[3])),{"kind":sys.argv[2]},1,"noopolis city-map-bake-tree-models.ts")';
  execFileSync("python3", ["-B", "-c", writer, file(kind), kind, input], { cwd: "blender" });
  execFileSync(process.execPath, ["scripts/pack-people.mjs", file(kind)]);
  return leaf;
}

// Orthographic colour masks. R is the skeleton, G the sparse sprays, B the full crown.
// Every channel stores coverage times shade so winter, autumn, tint and lighting stay live.
function render(mesh: GlbMesh, trunk: number, overhead: boolean, leaf: PNG | undefined) {
  const result = image(), depth = new Float32Array(size * size * 3).fill(-Infinity);
  const { indices, positions, fields, partOf, parts } = mesh;
  const vertices = Array.from(partOf, (_, i): [number, number, number, number, number, number] => {
    const x = positions[i * 3]!, y = positions[i * 3 + 1]!, z = positions[i * 3 + 2]!;
    const h = y < .3 ? y * trunk / .3 : trunk + (y - .3) * (1 - trunk) / .7;
    return [(x / 1.06 + .5) * size, (overhead ? .5 - z / 1.06 : h) * size, overhead ? h : z,
      fields[i * 4]!, fields[i * 4 + 2]!, fields[i * 4 + 3]!];
  });
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices[indices[i]!]!, b = vertices[indices[i + 1]!]!, c = vertices[indices[i + 2]!]!;
    const part = parts[partOf[indices[i]!]!], wood = part === "wood" || part === "twig";
    const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1], det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-8) continue;
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), maxX = Math.min(size, Math.ceil(Math.max(a[0], b[0], c[0])));
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), maxY = Math.min(size, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = minY; y < maxY; y++) for (let x = minX; x < maxX; x++) {
      const dx = x + .5 - a[0], dy = y + .5 - a[1];
      const u = (dx * cy - dy * cx) / det, v = (dy * bx - dx * by) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const at = (k: 2 | 3 | 4 | 5) => a[k] * (1 - u - v) + b[k] * u + c[k] * v;
      if (!wood && leaf && leaf.data[(Math.floor(at(4) * size) + Math.floor(at(5) * size) * size) * 4]! < 110) continue;
      const pos = y * size + x, z = at(2);
      for (let channel = wood ? 0 : part === "edge" ? 2 : 1; channel <= (wood ? 0 : 2); channel++) {
        const d = pos * 3 + channel;
        if (depth[d]! >= z) continue;
        depth[d] = z;
        result.data[pos * 4 + channel] = Math.round(at(3) * 255);
      }
    }
  }
  for (let i = 3; i < result.data.length; i += 4) result.data[i] = 255;
  return result;
}

const tmp = mkdtempSync(join(tmpdir(), "tree-bake-"));
try {
  await MeshoptDecoder.ready;
  const files: string[] = [];
  function layer(png: PNG) {
    const name = String(files.length).padStart(3, "0") + ".png";
    writeFileSync(join(tmp, name), PNG.sync.write(png));
    files.push(name);
  }
  for (const kind of models) {
    const leaf = species[kind] ? bake(kind) : undefined;
    const { meshes } = readGlb(readFileSync(file(kind)), MeshoptDecoder.decodeGltfBuffer);
    for (let i = 0; i < TREE_VARIANTS; i++)
      for (const top of [false, true]) layer(render(meshes.get(String(i))!, TREE_FORMS[kind].trunk, top, leaf));
    // One extra layer per species keeps the stride constant, including for solid Blender sprays.
    layer(leaf || image());
  }
  execFileSync("basisu", ["-linear", "-ktx2", "-uastc", "-uastc_level", "1", "-tex_array", "-tex_type", "2darray",
    "-mipmap", "-mip_filter", "box", ...files.flatMap(name => ["-file", name]), "-output_file", join(dir, "crowns.ktx2")], { cwd: tmp });
} finally { rmSync(tmp, { recursive: true, force: true }); }

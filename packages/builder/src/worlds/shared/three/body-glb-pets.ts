// Draws an authored animal model (body-models.ts) into a look's mesh in one coat: each face takes its part's paint,
// and a furred part's markings come from the fields its vertices carry (shade, pattern, patches, underside), worked out
// on the standing animal so a tabby keeps its stripes lying down. The coat is the instance paint, markings palette
// slots 1 and 2, eyes slot 3 and a collar slot 4 (look-pets.ts), so one model wears every coat of its breed.
import { selfLit, type CityMesh, type Material, type MeshSink } from "./city-mesh.ts";
import { slot, tinted } from "./look-kit.ts";
import { surfaceLight } from "./robot-body-geometry.ts";
import type { GlbMesh } from "./body-glb.ts";
import type { Point } from "../layout/index.ts";

const [mark, second, eyes, collar] = slot as [string, string, string, string];

/** How an animal's coat is marked: where the markings (slot 1) and second markings (slot 2) lie. */
export type CoatMarking = "none" | "saddle" | "chest" | "points" | "spots" | "patches" | "stripes" | "tricolor" | "mask" | "socks";

export interface Coat {
  marking: CoatMarking;
  // The cat mesh stores a second threshold in the face mask for the Siamese points.
  feline?: true;
  // The inside of an upright ear and the nose, which a coat does not paint.
  earIn?: string;
  nose?: string;
  // A horse's mane and hooves.
  mane?: Material;
  hoof?: string;
}

const furred = new Set(["body", "neck", "leg", "foot", "head", "muzzle", "tail", "ear"]);
const glint = selfLit("#fffdf6");

// The paint of a furred face from its part and its mean fields: pattern, patches, underside.
function furOf(coat: Coat, part: string, pattern: number, patches: number, under: number): Material {
  switch (coat.marking) {
    case "stripes": return pattern > .58 && under < .82 ? mark : tinted;
    case "spots": return pattern > .45 || part === "ear" && patches > .4 ? mark : tinted;
    case "saddle": return part === "muzzle" || part === "ear" || (part === "body" || part === "neck" || part === "tail") && under < .4 ? mark : tinted;
    case "chest": return under > .64 || part === "foot" || part === "muzzle" && under > .5 ? mark : tinted;
    case "socks": return part === "foot" || part === "muzzle" && under > .6 ? mark : tinted;
    case "points": return part === "ear" || part === "foot" || part === "tail" ||
      ((part === "head" || part === "leg") && under > .29) ? mark : tinted;
    case "mask": return part === "muzzle" || part === "ear" ? mark : tinted;
    // Patches gather on the head and ears; the body keeps only a few.
    case "patches": return patches > (part === "head" || part === "ear" ? .5 : .72) ? mark : patches < .26 ? second : tinted;
    case "tricolor":
      if (part === "head" || part === "ear") return mark;
      if (part === "body" || part === "neck" || part === "tail") return under < .38 && !(part === "tail" && under > .3) ? second : under < .6 ? mark : tinted;
      return tinted;
    default: return tinted;
  }
}

function paintOf(coat: Coat, part: string, fields: readonly number[]): Material {
  if (part === "tail" && coat.mane) return coat.mane;
  if (furred.has(part)) return furOf(coat, part, fields[1] ?? 0, fields[2] ?? 0, fields[3] ?? 0);
  switch (part) {
    case "eye": return coat.mane ? "#694126" : eyes;
    case "lock": return "#503829";
    case "lip": return "#38241c";
    case "lid": return "#251d19";
    case "claw": return "#655041";
    case "pad": return "#352925";
    case "pupil": return "#0c0a09";
    case "glint": return glint;
    case "nose": return coat.nose ?? "#1d1a18";
    case "nostril": return "#100e10";
    case "whisker": return "#efe6d6";
    case "earin": return coat.earIn ?? tinted;
    case "collar": return collar;
    case "mane": return coat.mane ?? second;
    case "hoof": return coat.hoof ?? "#2a2420";
    default: return tinted;
  }
}

// Lights are quantised so a model's thousands of faces share a few dozen paints.
const step = (light: number): number => Math.round(light * 40) / 40;

/** Writes an authored model into a mesh in a coat. */
export function drawGlbAnimal(m: Pick<MeshSink, "face">, mesh: GlbMesh, coat: Coat): void {
  const { parts, positions: p, fields: f, partOf, indices } = mesh, fields = [0, 0, 0, 0];
  const point = (i: number): Point => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t]!, b = indices[t + 1]!, c = indices[t + 2]!, part = parts[partOf[a]!] ?? "body";
    for (let k = 0; k < 4; k++) fields[k] = (f[a * 4 + k]! + f[b * 4 + k]! + f[c * 4 + k]!) / 3;
    const pa = point(a), pb = point(b), pc = point(c), shade = part === "glint" || part === "pupil" ? 1 : (fields[0] ?? .77) * 1.3;
    m.face([pa, pb, pc], paintOf(coat, part, fields), step(shade * surfaceLight(pa, pb, pc)));
  }
}

// Zero takes the body colour, one and two the markings, five to eight their intermediate colours.
function edge(value: number, pigment = 1): number {
  return value <= -.67 ? 0 : value >= .67 ? pigment : (pigment === 1 ? 5 : 7) + Number(value > 0);
}

/** UVs follow the rest skin. Corner colours interpolate between the instance and palette slots. */
export function coatSurface(mesh: CityMesh, source: GlbMesh, coat: Coat): void {
  if (mesh.surfaceData || !mesh.normals || mesh.vertexCount !== source.indices.length) return;
  const { indices, positions, fields, partOf, parts } = source;
  const surface = new Float32Array(indices.length * 4);
  const { vertices, normals } = mesh;
  let wrapX = 0, wrapY = 0;
  for (let corner = 0; corner < indices.length; corner++) {
    const index = indices[corner]!, offset = index * 4, name = parts[partOf[index]!]!;
    const animal = furred.has(name), fibre = animal || name === "mane" || name === "lock";
    const under = fields[offset + 3]!, x = positions[index * 3]!, y = positions[index * 3 + 1]!, z = positions[index * 3 + 2]!;
    const uv = corner * 4;
    surface[uv] = fibre ? (66 + 11 * Math.min(1, Math.max(0, (x + .85) * .61))) / 256 : .125;
    surface[uv + 1] = fibre ? (2 + 27 * under) / 128 : .125;
    surface[uv + 2] = fibre ? .83 : name === "eye" || name === "pupil" ? .19 : .48;
    if (name === "street") {
      // The study bakes literal RGB for facial features and a dye number plus intensity for fur.
      const dye = Math.round(under * 255), at = corner * 6 + 3;
      if (dye) {
        const light = Math.max(.01, 2 * fields[offset]!);
        vertices[at] = dye === 1 ? -light : dye - 1;
        vertices[at + 1] = dye === 1 ? 0 : -light;
        vertices[at + 2] = 0;
        surface[uv + 2] = .83;
      } else {
        for (let j = 0; j < 3; j++) vertices[at + j] = fields[offset + j]!;
      }
      continue;
    }
    if (!animal || name === "tail" && coat.mane) continue;
    let paint = furOf(coat, name, fields[offset + 1]!, fields[offset + 2]!, under);
    if (coat.marking === "spots") {
      paint = name === "ear" ? mark : tinted;
      if (name !== "ear" && name !== "foot" && name !== "tail") {
        // Wrap each triangle as a unit so the atlas sampler never crosses an unrelated tile.
        const u = x * 73 + Math.sin(y * 18) * 1.35, v = (y + Math.abs(z) * .32) * 73 + Math.sin(x * 13) * 1.7;
        if (corner % 3 === 0) {
          wrapX = 32 * Math.floor(u / 32);
          wrapY = 16 * Math.floor(v / 16);
        }
        surface[uv] = Math.min(127, Math.max(81, 88 + u - wrapX)) / 256;
        surface[uv + 1] = Math.min(31, Math.max(1, 8 + v - wrapY)) / 128;
      }
    }
    if (coat.marking === "patches" && (name === "ear" || name === "tail")) paint = mark;
    if (coat.marking === "patches" && name === "foot") paint = tinted;
    if (coat.marking === "tricolor" && name === "tail" && y > .761) paint = tinted;
    if (coat.mane && name === "foot" && y > (z > 0 ? .135 : .089)) paint = tinted;
    if (coat.mane && name === "head" && Math.abs(z) < .024 && x > .508) paint = mark;
    if ((coat.marking === "saddle" || coat.marking === "mask") && name === "head" && x > .484) paint = mark;
    if ((coat.marking === "chest" || coat.marking === "tricolor") && name === "head" && x > .478 && Math.abs(z) < .028)
      paint = coat.marking === "chest" ? mark : tinted;
    let pigment = paint === tinted ? 0 : paint === mark ? 1 : 2;
    if (name === "body" || name === "neck" || name === "leg" || (coat.feline && name === "head")) {
      if (coat.marking === "patches") {
        const patches = fields[offset + 2]!;
        const fade = name === "leg" ? Math.max(0, .39 - y) * 18 : 0;
        pigment = patches > .5 ? edge((patches - .72) * 9 - fade) : edge((.26 - patches) * 9 - fade, 2);
      }
      if (coat.marking === "chest") pigment = edge((under - .64) * 5);
      if (coat.marking === "saddle") pigment = edge((.41 - under) * 5);
      if (coat.marking === "tricolor") pigment = under < .38 ? 2 : edge((.62 - under) * 6);
      if (coat.marking === "points" && name !== "body") pigment = edge((under - .29) * 4);
    }
    if (coat.marking === "stripes") pigment = edge((fields[offset + 1]! - .58) * 3) * Number(under < .82);
    const normal = corner * 3, at = corner * 6 + 3;
    const light = fields[offset]! * 1.3 * (.94 - .11 * normals[normal + 1]!);
    vertices[at] = pigment || -light;
    vertices[at + 1] = pigment ? -light : 0;
    vertices[at + 2] = 0;
  }
  mesh.surfaceData = surface;
}

/** Mounts and draught horses share the crowded street mesh. The rider owns the instance colour. */
export function drawMount(sink: MeshSink, mesh: GlbMesh, x: number, z: number, coat: string): void {
  const scale = 1.4;
  drawGlbAnimal({
    face(points, material, light) {
      const paint = material === tinted ? coat : material === eyes ? "#241910" : material;
      sink.face(points.map(([ahead = 0, up = 0, side = 0]) => [x + ahead * scale, up * scale, z + side * scale]), paint, light);
    },
  }, mesh, { marking: "none", mane: "#392721" });
}

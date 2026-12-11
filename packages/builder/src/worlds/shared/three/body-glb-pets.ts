// Draws an authored animal model (body-models.ts) into a look's mesh in one coat: each face takes its part's paint,
// and a furred part's markings come from the fields its vertices carry (shade, pattern, patches, underside), worked out
// on the standing animal so a tabby keeps its stripes lying down. The coat is the instance paint, markings palette
// slots 1 and 2, eyes slot 3 and a collar slot 4 (look-pets.ts), so one model wears every coat of its breed.
import { selfLit, type Material, type MeshSink } from "./city-mesh.ts";
import { slot, tinted } from "./look-kit.ts";
import { surfaceLight } from "./robot-body-geometry.ts";
import type { GlbMesh } from "./body-glb.ts";
import type { Point } from "../layout/index.ts";

const [mark, second, eyes, collar] = slot as [string, string, string, string];

/** How an animal's coat is marked: where the markings (slot 1) and second markings (slot 2) lie. */
export type CoatMarking = "none" | "saddle" | "chest" | "points" | "spots" | "patches" | "stripes" | "tricolor" | "mask" | "socks";

export interface Coat {
  marking: CoatMarking;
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
    case "points": return part === "ear" || part === "muzzle" || part === "foot" || part === "tail" ? mark : tinted;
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
    case "eye": return eyes;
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

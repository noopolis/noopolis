// Distance-loaded European street, parked vehicle, bicycle, boat and houseboat models
// (street-props/amsterdam-street-{far,mid,near}.glb). Each mesh stores real-world metres (+X forward, +Y up)
// with baked vertex colours and a night-glow alpha flag (encoded as negative blue for the city shader).
import { loadModelFile } from "#body-models";
import { renderLook } from "../../core/index.ts";
import { readGlbSliced, type GlbMesh, type GlbModels } from "./body-glb.ts";
import { quayPropMesh, quayPropSize } from "./quay-prop-models.ts";

export type StreetLod = "far" | "mid" | "near";

const packs = new Map<StreetLod, GlbModels>();
const pending = new Map<StreetLod, Promise<void>>();
const vertexCache = new Map<string, Float32Array>();

function loadPack(lod: StreetLod): Promise<void> {
  const existing = pending.get(lod);
  if (existing) return existing;
  const job = Promise.all([
    loadModelFile("street-props/amsterdam-street-" + lod),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ])
    .then(async ([bytes, { MeshoptDecoder }]) => {
      await MeshoptDecoder.ready;
      packs.set(lod, await readGlbSliced(bytes, MeshoptDecoder.decodeGltfBuffer));
    })
    .catch((error: unknown) => {
      pending.delete(lod);
      console.error("Street prop pack failed to load:", lod, error);
    });
  pending.set(lod, job);
  return job;
}

/** Loads far, mid, and near street prop packs strictly in Detailed look (0 bytes in Default look). */
export function preloadAmsterdamStreetAssets(): Promise<void> {
  if (renderLook() !== "detailed") return Promise.resolve();
  return loadPack("far").then(() => Promise.all([loadPack("mid"), loadPack("near")])).then(() => {});
}

export const hasAmsterdamStreetAssets = (): boolean =>
  renderLook() === "detailed" && (packs.has("far") || packs.has("near"));

/** Unpacks a GlbMesh with baked RGB + material flag (a=0 matte, 0.35 clearcoat, 0.65 glass, 1.0 night glow). */
function unpackMesh(mesh: GlbMesh, lit: boolean, isLamp: boolean, tint?: readonly [number, number, number]): Float32Array {
  const { positions, fields, indices } = mesh;
  const out = new Float32Array(indices.length * 6);
  let at = 0;
  for (let i = 0; i < indices.length; i++) {
    const vi = indices[i]!;
    out[at++] = positions[vi * 3]!;
    out[at++] = positions[vi * 3 + 1]!;
    out[at++] = positions[vi * 3 + 2]!;
    let r = fields[vi * 4]!;
    let g = fields[vi * 4 + 1]!;
    let b = fields[vi * 4 + 2]!;
    const flag = fields[vi * 4 + 3]!;
    if (tint && flag > 0.22 && flag < 0.52) {
      // Only the glossy enamel of a bicycle's frame and fenders takes the colour; tyres, saddle, basket and rims keep theirs.
      const shade = 0.72 + Math.min(0.45, (r + g + b) / 3 * 1.4);
      r = Math.min(1, tint[0] * shade);
      g = Math.min(1, tint[1] * shade);
      b = Math.min(1, tint[2] * shade);
    }
    if (flag > 0.82 && lit) {
      // Street lamp globe emits bright LAMP_EMIT (lampFlag=1); houseboat windows preserve warm room gradient (lampFlag=2).
      out[at++] = r;
      out[at++] = g;
      out[at++] = (isLamp ? -1 : -3) - b;
    } else if (flag > 0.82) {
      // Unlit houseboat window: dark sky-reflecting glass (lampFlag = 5).
      out[at++] = 0.08;
      out[at++] = 0.11;
      out[at++] = -7 - 0.14;
    } else if (flag > 0.52) {
      // Dark reflective vehicle or houseboat glass (lampFlag = 5: Fresnel sky mirror + sun glint).
      out[at++] = r;
      out[at++] = g;
      out[at++] = -7 - b;
    } else if (flag > 0.22) {
      // Glossy clearcoat vehicle paint (lampFlag = 4: sky mirror + specular clearcoat).
      out[at++] = r;
      out[at++] = g;
      out[at++] = -5 - b;
    } else {
      out[at++] = r;
      out[at++] = g;
      out[at++] = b;
    }
  }
  return out;
}

const BIKE_TINTS: Readonly<Record<string, readonly [number, number, number]>> = {
  "bike-omafiets-green": [0.09, 0.16, 0.11],
  "bike-omafiets-red": [0.25, 0.09, 0.09],
  "bike-vintage-blue": [0.10, 0.14, 0.22],
  "bike-road-cream": [0.38, 0.36, 0.31],
};

function baseSlugOf(slug: string): string {
  if (slug.startsWith("bike-omafiets-")) return "bike-omafiets";
  if (slug.startsWith("bike-vintage-")) return "bike-vintage";
  if (slug.startsWith("bike-road-")) return "bike-road";
  return slug;
}

/** Nominal [length, width, height] in metres recorded in the pack's extras, if loaded. */
export function amsterdamStreetSize(slug: string): readonly [number, number, number] | undefined {
  if (slug.startsWith("quay-")) return quayPropSize(slug);
  const pack = packs.get("near") ?? packs.get("mid") ?? packs.get("far");
  const sizes = pack?.extras["sizes"] as Record<string, readonly [number, number, number]> | undefined;
  return sizes?.[baseSlugOf(slug)];
}

/** Returns cached six-float vertices for `slug` at `lod` (falling back to any loaded lod), or undefined before load. */
export function amsterdamStreetMesh(slug: string, lod: StreetLod, lit = true): Float32Array | undefined {
  if (slug.startsWith("quay-")) return quayPropMesh(slug, lod);
  const pack = packs.get(lod) ?? packs.get("mid") ?? packs.get("far") ?? packs.get("near");
  const mesh = pack?.meshes.get(baseSlugOf(slug));
  if (!mesh) return undefined;
  const actualLod = packs.get(lod) === pack ? lod : packs.get("mid") === pack ? "mid" : packs.get("far") === pack ? "far" : "near";
  const key = `${slug}/${actualLod}/${lit ? 1 : 0}`;
  let buf = vertexCache.get(key);
  if (!buf) {
    buf = unpackMesh(mesh, lit, slug === "street-lamp", BIKE_TINTS[slug]);
    vertexCache.set(key, buf);
  }
  return buf;
}

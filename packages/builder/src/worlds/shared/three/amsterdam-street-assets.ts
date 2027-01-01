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
let loadingPacks = 0;

function loadPack(lod: StreetLod): Promise<void> {
  const existing = pending.get(lod);
  if (existing) return existing;
  loadingPacks++;
  const job = Promise.all([
    loadModelFile("street-props/amsterdam-street-" + lod),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ])
    .then(async ([bytes, { MeshoptDecoder }]) => {
      await MeshoptDecoder.ready;
      packs.set(lod, await readGlbSliced(bytes, MeshoptDecoder.decodeGltfBuffer));
    })
    .catch((error: unknown) => {
      // Not asked for again until the city is opened again: a request a frame would keep the street waiting for ever.
      console.error("Street prop pack failed to load:", lod, error);
    })
    .finally(() => { loadingPacks--; });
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

export const amsterdamStreetAssetMask = (): number =>
  renderLook() !== "detailed" ? 0 : (packs.has("far") ? 1 : 0) | (packs.has("mid") ? 2 : 0) | (packs.has("near") ? 4 : 0);

export const amsterdamStreetAssetsPending = (): boolean =>
  renderLook() === "detailed" && loadingPacks > 0;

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

// The lantern models thin their post to a sliver above its foot. This post of true thickness stands in its place, from the
// foot to the arm: metres from the model's middle, and wider far away so that it never falls between two pixels.
const LAMP_POST = { x: 0.173, from: 0.9, to: 3.36, colour: [0.12, 0.18, 0.15] } as const;
const POST_RADIUS: Readonly<Record<StreetLod, number>> = { near: 0.023, mid: 0.025, far: 0.031 };

function withPost(mesh: Float32Array, r: number, sides: number): Float32Array {
  const { x, from, to, colour } = LAMP_POST, post: number[] = [];
  const at = (i: number, y: number): readonly number[] => [x + Math.cos(i / sides * 2 * Math.PI) * r, y, Math.sin(i / sides * 2 * Math.PI) * r, ...colour];
  for (let i = 0; i < sides; i++) for (const corner of [at(i + 1, from), at(i, from), at(i, to), at(i + 1, from), at(i, to), at(i + 1, to)]) post.push(...corner);
  const out = new Float32Array(mesh.length + post.length);
  out.set(mesh);
  out.set(post, mesh.length);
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

/** The name of the model this code builds itself instead of reading it from the pack. */
const ownModel = (slug: string): string | undefined => slug === "street-bollard" ? "quay-bollard" : slug.startsWith("quay-") ? slug : undefined;

/** Nominal [length, width, height] in metres recorded in the pack's extras, if loaded. */
export function amsterdamStreetSize(slug: string): readonly [number, number, number] | undefined {
  const own = ownModel(slug);
  if (own) return quayPropSize(own);
  const pack = packs.get("near") ?? packs.get("mid") ?? packs.get("far");
  const sizes = pack?.extras["sizes"] as Record<string, readonly [number, number, number]> | undefined;
  return sizes?.[baseSlugOf(slug)];
}

/** Returns cached six-float vertices for `slug` at `lod` (falling back to any loaded lod), or undefined before load. */
export function amsterdamStreetMesh(slug: string, lod: StreetLod, lit = true): Float32Array | undefined {
  const own = ownModel(slug);
  if (own) return quayPropMesh(own, lod);
  // The coarsest lantern has no post and hardly a lamp: far away stands the middle one with a wider post.
  const lamp = slug === "street-lamp", pack = packs.get(lamp && lod === "far" ? "mid" : lod) ?? packs.get("mid") ?? packs.get("far") ?? packs.get("near");
  const mesh = pack?.meshes.get(baseSlugOf(slug));
  if (!mesh) return undefined;
  const actualLod = packs.get(lod) === pack ? lod : packs.get("mid") === pack ? "mid" : packs.get("far") === pack ? "far" : "near";
  const key = `${slug}/${lamp ? lod : actualLod}/${lit ? 1 : 0}`;
  let buf = vertexCache.get(key);
  if (!buf) {
    buf = unpackMesh(mesh, lit, lamp, BIKE_TINTS[slug]);
    if (lamp) buf = withPost(buf, POST_RADIUS[lod], lod === "near" ? 10 : 6);
    vertexCache.set(key, buf);
  }
  return buf;
}

/** Releases unpacked Amsterdam street prop packs and vertex caches when leaving Amsterdam. */
export function releaseAmsterdamStreetAssets(): void {
  packs.clear();
  pending.clear();
  vertexCache.clear();
}

/** The shape a slim post takes beyond about 80 m, or undefined for what is wide enough: a pixel spans 10 to 25 cm there. */
export function amsterdamDistantMesh(slug: string): Float32Array | undefined {
  if (slug === "quay-lantern") return quayPropMesh("quay-lantern-distant", "far");
  const mesh = slug === "street-lamp" ? packs.get("mid")?.meshes.get(slug) : undefined, key = `${slug}/distant`;
  if (mesh && !vertexCache.has(key)) vertexCache.set(key, withPost(unpackMesh(mesh, true, true), 0.075, 6));
  return vertexCache.get(key);
}

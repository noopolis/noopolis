// Stones that stand many times in a building and are looked at from near: each kind is one model in a few sizes, drawn at
// all its places at once. How large a stone is on the canvas picks its size; what is out of the picture is not drawn, and
// only throws its shadow. The stones are sorted anew only when the eye moves. Owned by the code that knows the building.
import {
  BufferAttribute, FrontSide, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, RawShaderMaterial, RedFormat, Texture,
  type Camera, type Object3D, type WebGLRenderer,
} from "three";
import type { AxisView } from "./axis-camera.ts";
import type { StoneArrays } from "./carved-stone-mesh.ts";
import { carvedStoneFragment, carvedStoneShadowVertex, carvedStoneVertex } from "./carved-stone-shader.ts";
import type { CityUniforms } from "./person-glb-light.ts";
import { makeDepthMaterial, type ShadowCaster } from "./sun-shadow-pass.ts";

export interface CarvedModel {
  /** From the finest on; each is drawn down to so many CSS pixels of the stone's own size, the last to the end. */
  readonly levels: readonly { readonly arrays: StoneArrays; readonly down: number }[];
  /** Its fine cuts as a picture for the first level, and how steep its slopes are. */
  readonly map?: { readonly picture: ImageBitmap; readonly depth: number };
}
export interface CarvedPlace {
  /** The foot in world units, the level way its front looks, world units a metre, how much deeper than its model, seed, and rise a metre back. */
  readonly at: readonly [number, number, number]; readonly front: readonly [number, number]; readonly size: number; readonly deep: number; readonly seed: number; readonly lean?: number;
}
/** What a drawing outside the scene gets each frame to put itself among the rest. */
export interface OwnStage {
  readonly list: Object3D[]; readonly casters: ShadowCaster[]; readonly view: AxisView; readonly city: () => CityUniforms; readonly renderer: WebGLRenderer; readonly camera: Camera;
}
export interface OwnDraw { emit(stage: OwnStage): void; /** Frees what it holds on the graphics card; the next frame may take it up again. */ dispose(): void }

/** Who is drawn finer keeps it a little past the line, so that no stone flips back and forth. */
const KEEP = 1.15;
/** One size of a stone: the places it is drawn at, by their number, and how many of them. */
interface Batch { readonly mesh: Mesh; readonly rows: Float32Array[]; readonly held: Int32Array; count: number }
interface Kind { readonly places: readonly CarvedPlace[]; readonly middle: readonly [number, number, number]; readonly radius: number; readonly downs: readonly number[]; readonly batches: readonly Batch[]; readonly all: Batch; readonly had: Uint8Array }

const ATTRIBUTES = [["stoneAt", 4], ["stoneTurn", 4], ["stoneLean", 1]] as const;
function batchOf(a: StoneArrays, room: number, material: RawShaderMaterial): Batch {
  const g = new InstancedBufferGeometry(), rows = ATTRIBUTES.map(([, n]) => new Float32Array(room * n));
  g.setAttribute("position", new BufferAttribute(a.position, 3));
  g.setAttribute("normal", new BufferAttribute(a.normal, 4, true));
  g.setAttribute("look", new BufferAttribute(a.look, 4, true));
  if (a.uv) g.setAttribute("uv", new BufferAttribute(a.uv, 2, true));
  g.setIndex(new BufferAttribute(a.index, 1));
  ATTRIBUTES.forEach(([name, n], i) => g.setAttribute(name, new InstancedBufferAttribute(rows[i]!, n)));
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  return { mesh, rows, held: new Int32Array(room).fill(-1), count: 0 };
}
function put({ rows: [at, turn, lean] }: Batch, i: number, p: CarvedPlace): void {
  at!.set([...p.at, p.size], i * 4); turn!.set([...p.front, p.deep, p.seed], i * 4); lean![i] = p.lean ?? 0;
}
function send(batch: Batch, count: number, fresh: boolean): void {
  const g = batch.mesh.geometry as InstancedBufferGeometry;
  batch.count = g.instanceCount = count;
  if (fresh) for (const [name] of ATTRIBUTES) g.attributes[name]!.needsUpdate = true;
}

export class CarvedStones implements OwnDraw {
  private readonly kinds: readonly Kind[];
  private readonly materials: readonly RawShaderMaterial[] = [];
  private readonly textures: Texture[] = [];
  private shade: RawShaderMaterial | undefined; private city: CityUniforms | undefined; private seen = ""; private built = false;
  /** Triangles and draw calls of the last frame, without shadows. */
  drawn = { triangles: 0, calls: 0 };

  constructor(stones: readonly { readonly model: CarvedModel; readonly places: readonly CarvedPlace[] }[]) {
    const plain = this.material(undefined, 0);
    this.kinds = stones.filter(({ places }) => places.length).map(({ model: { levels, map }, places }) => {
      let low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      const { position } = levels[0]!.arrays;
      for (let i = 0; i < position.length; i += 3) { low = low.map((v, k) => Math.min(v, position[i + k]!)); high = high.map((v, k) => Math.max(v, position[i + k]!)); }
      const cut = map ? this.material(this.texture(map.picture), map.depth) : plain, batches = levels.map(({ arrays }, i) => batchOf(arrays, places.length, i ? plain : cut));
      const all = batchOf(levels[levels.length - 1]!.arrays, places.length, plain);
      places.forEach((p, i) => { put(all, i, p); });
      send(all, places.length, true);
      return { places, middle: low.map((v, k) => (v + high[k]!) / 2) as [number, number, number], radius: Math.hypot(...low.map((v, k) => high[k]! - v)) / 2, downs: levels.map(({ down }) => down), batches, all, had: new Uint8Array(places.length).fill(levels.length) };
    });
  }

  private texture(picture: ImageBitmap): Texture {
    const t = new Texture(picture);
    // A grey picture: one byte a point, a quarter of what four colours would hold.
    t.format = RedFormat; t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
    this.textures.push(t);
    return t;
  }
  private material(map: Texture | undefined, depth: number): RawShaderMaterial {
    const m = new RawShaderMaterial({
      name: map ? "CarvedStoneCuts" : "CarvedStone", vertexShader: carvedStoneVertex, fragmentShader: carvedStoneFragment, glslVersion: GLSL3, side: FrontSide, blending: NoBlending,
      ...(map && { defines: { CUT_MAP: 1 }, uniforms: { cutMap: { value: map }, cutDepth: { value: depth } } }),
    });
    (this.materials as RawShaderMaterial[]).push(m);
    return m;
  }

  /** Whether the programs are linked, so that the first picture with stones does not wait for them. */
  get ready(): boolean { return this.built; }

  /** Links the programs beside the page's own work; `then` once they are. */
  private prepare({ renderer, camera, city }: OwnStage): void {
    this.city = city();
    for (const m of this.materials) Object.assign(m.uniforms, this.city);
    this.shade = makeDepthMaterial(carvedStoneShadowVertex, { sunLightMatrix: this.city["sunLightMatrix"]! });
    const probe = new Mesh(this.kinds[0]!.all.mesh.geometry, this.materials[0]);
    void renderer.compileAsync(probe, camera).then(() => { this.built = true; }, () => { this.built = true; });
  }

  emit(stage: OwnStage): void {
    if (!this.kinds.length) return;
    if (!this.city) this.prepare(stage);
    if (!this.built) return;
    const night = !!this.city!["lampField"]?.value;
    for (const m of this.materials) if (!!m.defines["NIGHT_LAMPS"] !== night) { if (night) m.defines["NIGHT_LAMPS"] = 1; else delete m.defines["NIGHT_LAMPS"]; m.needsUpdate = true; }
    const { view, list, casters } = stage, eye = view.perspective, key = [...(eye ? [...eye.eye, eye.focal] : [view.scale, view.ox, view.oy]), ...view.front, ...view.right, view.w, view.h].join();
    if (key !== this.seen) { this.seen = key; for (const kind of this.kinds) sort(kind, view); }
    this.drawn = { triangles: 0, calls: 0 };
    for (const { batches, all } of this.kinds) {
      for (const batch of batches) if (batch.count) { list.push(batch.mesh); this.drawn.calls++; this.drawn.triangles += batch.count * batch.mesh.geometry.index!.count / 3; }
      casters.push({ geometry: all.mesh.geometry, instanced: true, still: true, material: this.shade! });
    }
  }

  dispose(): void {
    for (const { batches, all } of this.kinds) for (const { mesh } of [...batches, all]) mesh.geometry.dispose();
    for (const part of [...this.materials, ...this.textures]) part.dispose();
    this.shade?.dispose(); this.shade = undefined; this.city = undefined; this.built = false; this.seen = "";
  }
}

/** Gives every place of a kind the size it needs for this eye, or none. */
function sort(kind: Kind, view: AxisView): void {
  const { places, middle: [mx, my, mz], radius, downs, batches, had } = kind, eye = view.perspective, { front, right, down, w, h } = view, counts = batches.map(() => 0), fresh = batches.map(() => false);
  places.forEach((p, i) => {
    const [fx, fz] = p.front, z = mz * p.deep, x0 = p.at[0] + (fz * mx + fx * z) * p.size, y0 = p.at[1] + (my - mz * (p.lean ?? 0)) * p.size, z0 = p.at[2] + (fz * z - fx * mx) * p.size, r = radius * p.size * Math.max(1, p.deep);
    let level = -1;
    if (eye) {
      const dx = x0 - eye.eye[0]!, dy = y0 - eye.eye[1]!, dz = z0 - eye.eye[2]!, depth = -(dx * front[0] + dy * front[1] + dz * front[2]);
      const beside = (along: number, half: number): boolean => (Math.abs(along) * eye.focal - depth * half) / Math.hypot(eye.focal, half) > r;
      if (depth > -r && !beside(dx * right[0] + dy * right[1] + dz * right[2], w / 2) && !beside(dx * down[0] + dy * down[1] + dz * down[2], h / 2))
        level = levelOf(2 * r * eye.focal / Math.max(Math.hypot(dx, dy, dz) - r * .5, .05), downs, had[i]!);
    } else level = levelOf(2 * r * view.scale, downs, had[i]!);
    if (level < 0) return;
    had[i] = level;
    // Most looks around change no list: only a row that holds another place now is written and sent again.
    const batch = batches[level]!, row = counts[level]!++;
    if (batch.held[row] !== i) { batch.held[row] = i; put(batch, row, p); fresh[level] = true; }
  });
  batches.forEach((batch, i) => { send(batch, counts[i]!, fresh[i]!); });
}
/** The size a stone of so many pixels is drawn in: the one it had stays a little past its line. */
export function levelOf(pixels: number, downs: readonly number[], had: number): number {
  for (let level = 0; level < downs.length - 1; level++) if (pixels * (had <= level ? KEEP : 1) >= downs[level]!) return level;
  return downs.length - 1;
}

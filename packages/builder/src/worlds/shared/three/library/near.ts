// The near bodies, each with its own file: asked for when somebody comes near, one at a time and the nearest first. Until
// a file is in, and beyond the few that are held, the full far body stands there.
import { BufferAttribute, CustomBlending, DoubleSide, GLSL3, IntType, LessEqualDepth, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, SrcAlphaFactor, type IUniform, type Object3D } from "three";
import { loadPeopleFile } from "#library-people";
import type { AxisView } from "../axis-camera.ts";
import { makeDepthMaterial, type ShadowCaster } from "../sun-shadow-pass.ts";
import { fileOf, nearChild } from "./child.ts";
import { sitting, type Shown } from "./figure.ts";
import type { Choice, Figure } from "./frame.ts";
import { notifyLibrary } from "./frame.ts";
import { readNear, type NearBody } from "./pack.ts";
import { Rows } from "./rows.ts";
import { crowdFragment, crowdVertex, shadowVertex } from "./shader.ts";
import { openFolds, pictureOf, pictureReader, textureBytes, type PictureReader } from "./textures.ts";

/** How many files are held, and how many people stand near at once. */
export const HELD = 8, MOST_NEAR = 14;
/** How long a body nobody near wears is still held, seconds. */
export const KEPT = 12;

class Body {
  readonly rows: Rows;
  worn = performance.now();
  private readonly materials: RawShaderMaterial[];
  private readonly pictures;
  readonly shade: RawShaderMaterial;

  constructor(body: NearBody, uniforms: Record<string, IUniform>, reader: PictureReader) {
    this.pictures = { picture: pictureOf(reader.open(body.picture, reader.small), 4, notifyLibrary), folds: pictureOf(openFolds(body.folds, reader.small), 2, notifyLibrary), zones: pictureOf(reader.open(body.zones, reader.small), 1, notifyLibrary) };
    const [r0 = 0, g0 = 0, b0 = 0, r1 = 0, g1 = 0, b1 = 0, mix = 0] = body.tone ?? [];
    const own = { ...uniforms, ...this.pictures, nearSpan: { value: body.span }, seatSpan: { value: body.seat?.span ?? [0, 0] }, seam: { value: body.woven ? 1 : 0 },
      clothSmooth: { value: body.clean ? 0 : 1 }, toneRoot: { value: [r0, g0, b0] }, toneTip: { value: [r1, g1, b1] }, toneMix: { value: mix } };
    const base = { glslVersion: GLSL3, vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true, body.metal), side: DoubleSide, depthFunc: LessEqualDepth } as const;
    this.materials = [new RawShaderMaterial({ ...base, uniforms: { ...own, rim: { value: 0 } } }), new RawShaderMaterial({ ...base, uniforms: { ...own, rim: { value: 1 } },
      transparent: true, depthWrite: false, forceSinglePass: true, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor })];
    this.shade = makeDepthMaterial(shadowVertex(true), { ...own, sunLightMatrix: uniforms["sunLightMatrix"]! });
    this.rows = new Rows(body.index.length, this.materials);
    const g = this.rows.geometry, joints = new BufferAttribute(body.joints, 4);
    joints.gpuType = IntType;
    g.setIndex(new BufferAttribute(body.index, 1));
    g.setAttribute("position", new BufferAttribute(body.places, 4, true)); g.setAttribute("normal", new BufferAttribute(body.normals, 4, true));
    g.setAttribute("uv", new BufferAttribute(body.uv, 2, true)); g.setAttribute("joints", joints);
    g.setAttribute("weights", new BufferAttribute(body.weights, 4, true)); g.setAttribute("strand", new BufferAttribute(body.strands, 4, true));
    if (body.seat) g.setAttribute("seat", new BufferAttribute(body.seat.places, 4, true));
    g.addGroup(0, body.index.length, 0);
    if (body.solid < body.index.length) g.addGroup(body.solid, body.index.length - body.solid, 1);
  }
  ready(): boolean { return Object.values(this.pictures).every((p) => p.value); }
  bytes(): number { return Object.values(this.pictures).reduce((all, p) => all + textureBytes(p.value), this.rows.bytes()); }
  dispose(): void { for (const part of [this.rows, ...this.materials, this.shade, ...Object.values(this.pictures)]) part.dispose(); }
}

export class NearPeople {
  readonly bodies = new Map<string, Body | null>();
  private readonly uniforms: Record<string, IUniform>;
  private readonly build: (object: Object3D) => Promise<unknown>;
  private readonly reader: PictureReader; private readonly joints: readonly string[];
  private readonly pixel = { value: .001 };
  private readonly asked = new Set<string>();
  private readonly held: number; private readonly most: number;
  private loading = false; private gone = false; private drawn = 0;

  constructor(motionMap: IUniform, city: Readonly<Record<string, IUniform>>, build: (object: Object3D) => Promise<unknown>, reader: PictureReader, joints: readonly string[],
    [held, most]: readonly [number, number, boolean?] = [HELD, MOST_NEAR]) {
    this.joints = joints; this.held = held; this.most = most;
    this.uniforms = { ...city, motionMap, strandPixel: this.pixel }; this.build = build; this.reader = reader;
  }

  begin(view: AxisView): void {
    this.pixel.value = 1 / ((view.perspective?.focal ?? view.scale) * Math.min(2, globalThis.devicePixelRatio || 1));
    this.asked.clear(); this.drawn = 0;
    for (const body of this.bodies.values()) body?.rows.begin();
  }

  /** Puts somebody near on their own body; false while its file is not in. Call it for the nearest first. */
  add(f: Figure, c: Choice, size: number, now: Shown, before: Shown, left: number): boolean {
    const { id } = c.person;
    if (!this.asked.has(id) && this.asked.size >= this.held || this.drawn >= this.most) return false;
    this.asked.add(id);
    const body = this.bodies.get(id);
    if (body) body.worn = performance.now();
    if (!body?.ready()) return false;
    body.rows.add(f, c, size, now, before, left, sitting(now, before, left), 0);
    this.drawn++;
    return true;
  }

  emit(list: Object3D[], casters: ShadowCaster[] | null): void {
    for (const body of this.bodies.values()) if (body?.rows.send()) {
      list.push(body.rows.mesh);
      casters?.push({ geometry: body.rows.geometry, instanced: true, material: body.shade });
    }
    for (const [id, body] of this.bodies) if (body && performance.now() - body.worn > KEPT * 1000) this.drop(id);
    if (this.loading) return;
    for (const id of this.asked) if (!this.bodies.has(id)) { void this.load(id); return; }
  }

  private async load(id: string): Promise<void> {
    this.loading = true;
    try {
      const bytes = await loadPeopleFile(fileOf(id)), body = bytes && nearChild(id, await readNear(bytes), this.joints);
      if (this.gone) return;
      for (const old of this.bodies.keys()) if (this.bodies.size >= this.held && !this.asked.has(old)) this.drop(old);
      const made = body ? new Body(body, this.uniforms, this.reader) : null;
      if (made) await this.build(made.rows.mesh);
      if (this.gone) made?.dispose(); else this.bodies.set(id, made);
    } catch { this.bodies.set(id, null); } finally { this.loading = false; if (!this.gone) notifyLibrary(); }
  }

  private drop(id: string): void { this.bodies.get(id)?.dispose(); this.bodies.delete(id); }
  /** Is a file of somebody near still on its way? Then the next picture will differ, also while nobody moves. */
  waiting(): boolean { return this.loading || [...this.asked].some((id) => { const body = this.bodies.get(id); return body === undefined || body?.ready() === false; }); }
  bytes(): number { let all = 0; for (const body of this.bodies.values()) all += body?.bytes() ?? 0; return all; }
  dispose(): void { this.gone = true; for (const body of this.bodies.values()) body?.dispose(); this.bodies.clear(); }
}

const readers = new WeakMap<import("three").WebGLRenderer, { reader: PictureReader; refs: number }>();

// A named person at home already has a skeleton pose. Only their individual file is needed.
export async function residentBody(id: string, uniforms: Record<string, IUniform>, renderer: import("three").WebGLRenderer) {
  const bytes = await loadPeopleFile(id);
  if (!bytes) return;
  const data = await readNear(bytes);
  let shared = readers.get(renderer);
  if (!shared) readers.set(renderer, shared = { reader: pictureReader(renderer), refs: 0 });
  shared.refs++;
  const body = new Body(data, uniforms, shared.reader);
  return { rows: body.rows, ready: () => body.ready(), bytes: () => body.bytes(),
    dispose() {
      body.dispose();
      if (!--shared.refs) { shared.reader.dispose(); readers.delete(renderer); }
    } };
}

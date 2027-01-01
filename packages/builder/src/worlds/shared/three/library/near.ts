// The near bodies, each with its own file: asked for when somebody comes near, one at a time and the nearest first. Until
// a file is in, and beyond the few that are held, the full far body stands there.
import { BufferAttribute, CustomBlending, DoubleSide, GLSL3, IntType, LessEqualDepth, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, SrcAlphaFactor, type IUniform, type Object3D } from "three";
import { loadPeopleFile } from "#library-people";
import type { AxisView } from "../axis-camera.ts";
import { makeDepthMaterial, type ShadowCaster } from "../sun-shadow-pass.ts";
import { fileOf, nearChild } from "./child.ts";
import { isCovered } from "./choice.ts";
import { sitting, type Shown } from "./figure.ts";
import type { Choice, Figure } from "./frame.ts";
import { notifyLibrary } from "./frame.ts";
import { readNear, type NearBody } from "./pack.ts";
import { Rows } from "./rows.ts";
import { crowdFragment, crowdVertex, shadowVertex } from "./shader.ts";
import { openFolds, pictureOf, pictureReader, textureBytes, type PictureReader } from "./textures.ts";

/** How many files are held, and how many people stand near at once. */
export const HELD = 8, MOST_NEAR = 14;
/** How many files are held and how many people stand near; `house`: people on seats all around the eye. Only those in
 *  the picture come near then, `full` of them have the full far body, and the folds of the many files have half the size. */
export type NearLimits = readonly [held: number, most: number, house?: { readonly full: number }];
/** How long a body nobody near wears is still held, seconds. */
export const KEPT = 12;

class Body {
  readonly rows: Rows;
  worn = performance.now();
  private readonly materials: RawShaderMaterial[];
  private readonly pictures;
  readonly shade: RawShaderMaterial;

  /** `told` hears of every picture that is in, and of the first that never comes: then the others are given back, also late ones. */
  constructor(body: NearBody, uniforms: Record<string, IUniform>, reader: PictureReader, smallFolds = reader.small, told = notifyLibrary) {
    const done = (): void => { if (this.failed()) this.giveBack(); told(); };
    this.pictures = { picture: pictureOf(() => reader.open(body.picture, reader.small), 4, done), folds: pictureOf(() => openFolds(body.folds, smallFolds), 2, done), zones: pictureOf(() => reader.open(body.zones, reader.small), 1, done) };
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
  failed(): boolean { return Object.values(this.pictures).some((p) => p.failed); }
  /** Whether all its pictures came, as soon as that is known. */
  settled(): Promise<boolean> {
    return new Promise((tell) => { for (const p of Object.values(this.pictures)) void p.over.then(() => { if (this.failed()) tell(false); else if (this.ready()) tell(true); }); });
  }
  /** Nothing is unpacked for it any more. */
  over(): Promise<unknown> { return Promise.all(Object.values(this.pictures).map((p) => p.over)); }
  private giveBack(): void { for (const p of Object.values(this.pictures)) p.dispose(); }
  bytes(): number { return Object.values(this.pictures).reduce((all, p) => all + textureBytes(p.value), this.rows.bytes()); }
  dispose(): void { this.giveBack(); for (const part of [this.rows, ...this.materials, this.shade]) part.dispose(); }
}

export class NearPeople {
  readonly bodies = new Map<string, Body | null>();
  private readonly uniforms: Record<string, IUniform>;
  private readonly build: (object: Object3D) => Promise<unknown>;
  private readonly reader: PictureReader; private readonly joints: readonly string[];
  private readonly pixel = { value: .001 };
  private readonly asked = new Set<string>();
  private readonly held: number; private readonly most: number; private readonly smallFolds: boolean;
  private loading = false; private making: Body | null = null; private gone = false; private drawn = 0;

  constructor(motionMap: IUniform, city: Readonly<Record<string, IUniform>>, build: (object: Object3D) => Promise<unknown>, reader: PictureReader, joints: readonly string[],
    [held, most, house]: NearLimits = [HELD, MOST_NEAR]) {
    this.joints = joints; this.held = held; this.most = most; this.smallFolds = !!house || !!reader.small;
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
      const made = this.making = body ? new Body(body, this.uniforms, this.reader, this.smallFolds, () => { this.settle(id); notifyLibrary(); }) : null;
      if (made) await this.build(made.rows.mesh);
      if (this.gone) return;
      this.bodies.set(id, made); this.settle(id);
    } catch { if (!this.gone) { this.making?.dispose(); this.bodies.set(id, null); } } finally { this.making = null; this.loading = false; if (!this.gone) notifyLibrary(); }
  }

  /** A body whose pictures never come is as one without a file: nobody waits for it, the far body stays. */
  private settle(id: string): void { const body = this.bodies.get(id); if (body?.failed()) { body.dispose(); this.bodies.set(id, null); } }

  private drop(id: string): void { this.bodies.get(id)?.dispose(); this.bodies.delete(id); }
  /** Is a file of somebody near still on its way? Then the next picture will differ, also while nobody moves. */
  waiting(): boolean { return this.loading || [...this.asked].some((id) => { const body = this.bodies.get(id); return body === undefined || body?.ready() === false; }); }
  bytes(): number { let all = 0; for (const body of this.bodies.values()) all += body?.bytes() ?? 0; return all; }
  dispose(): void { this.gone = true; this.making?.dispose(); for (const body of this.bodies.values()) body?.dispose(); this.bodies.clear(); }
}

/** A body that somebody at home wears alone. */
export type NearResident = ReturnType<typeof nearResident>;
export function nearResident(data: NearBody, uniforms: Record<string, IUniform>, reader: PictureReader) {
  const body = new Body(data, uniforms, reader);
  return { rows: body.rows, ready: () => body.ready(), bytes: () => body.bytes(), settled: body.settled(), over: body.over(), dispose: () => { body.dispose(); } };
}
export { readNear };

const readers = new WeakMap<import("three").WebGLRenderer, { reader: PictureReader; refs: number }>();

export interface ResidentMetrics {
  readonly eyeX: number; readonly eyeY: number; readonly eyeZ: number;
  readonly eyeRx: number; readonly eyeRy: number;
  readonly neckY: number;
  readonly skullY: number; readonly skullZ: number; readonly skullR: number;
  readonly ratio: number; readonly ankleX: number;
  readonly child: boolean; readonly hatted: boolean;
}

export function measureResident(id: string, body: NearBody, tall: boolean): ResidentMetrics {
  const [low, reach] = body.span, { places, joints } = body, child = fileOf(id) !== id;
  let eyeX = 0, eyeY = 0, eyeZ = 0, eyeN = 0, eyeMinX = 9, eyeMaxX = -9, eyeMinY = 9, eyeMaxY = -9;
  let neckY = 9, footX = 0, footN = 0;
  for (let i = 0; i < places.length; i += 4) {
    const x = places[i]! / 65535 * reach + low, y = places[i + 1]! / 65535 * reach + low, z = places[i + 2]! / 65535 * reach + low;
    const j0 = joints[i]!, j1 = joints[i + 1]!, bone = j0 & 127;
    if (places[i + 3]! > 32767) {
      const ax = Math.abs(x);
      eyeX += ax; eyeY += y; eyeZ += z; eyeN++;
      if (ax < eyeMinX) eyeMinX = ax; if (ax > eyeMaxX) eyeMaxX = ax;
      if (y < eyeMinY) eyeMinY = y; if (y > eyeMaxY) eyeMaxY = y;
    }
    if (j1 > 127 && j0 <= 127) continue;
    if (bone === 54 && Math.abs(x) < .07 && z > -.06 && y < neckY) neckY = y;
    if (bone === 61) { footX += Math.abs(x); footN++; }
  }
  const ex = eyeN ? eyeX / eyeN : .032, ey = eyeN ? eyeY / eyeN : (tall ? 1.645 : 1.556), ez = eyeN ? eyeZ / eyeN : (tall ? .1 : .079);
  const estNeck = ey - (tall ? .150 : .132);
  const ny = neckY < 8 ? Math.max(estNeck - .025, Math.min(estNeck + .025, neckY)) : estNeck;
  const ratio = Math.max(.9, Math.min(1.08, ny / (tall ? 1.499 : 1.429)));
  return {
    eyeX: ex, eyeY: ey, eyeZ: ez,
    eyeRx: eyeN ? Math.max(.027, (eyeMaxX - eyeMinX) * .8) : .027,
    eyeRy: eyeN ? Math.max(.018, (eyeMaxY - eyeMinY) * .54) : .018,
    neckY: ny,
    skullY: ey + (child ? .012 : .011), skullZ: ez - (child ? .075 : .066),
    skullR: (child ? .112 : tall ? .097 : .09) * (child ? 1 : ratio),
    ratio, ankleX: footN ? footX / footN : (tall ? .195 : .168),
    child, hatted: isCovered(fileOf(id)),
  };
}

// A named person at home already has a skeleton pose. Only their individual file is needed.
export async function residentBody(id: string, uniforms: Record<string, IUniform>, renderer: import("three").WebGLRenderer,
  joints?: readonly string[], tall?: boolean) {
  const bytes = await loadPeopleFile(fileOf(id));
  if (!bytes) return;
  const raw = await readNear(bytes);
  const data = joints ? nearChild(id, raw, joints) : raw;
  const metrics = measureResident(id, data, tall ?? false);
  let shared = readers.get(renderer);
  if (!shared) readers.set(renderer, shared = { reader: pictureReader(renderer), refs: 0 });
  const body = nearResident(data, uniforms, shared.reader);
  shared.refs++;
  return { ...body, metrics,
    dispose() {
      body.dispose();
      if (!--shared.refs) { shared.reader.dispose(); readers.delete(renderer); }
    } };
}

// Draws everybody the library dresses: one draw call for each body size, one for what they carry and one for the dark
// spots under them. How tall somebody stands on the canvas picks their body. Seen from above, the smallest are drawn
// larger than life so the crowd still reads, and come down to their own size smoothly as the view comes near.
import { pedalAngle } from "./pedals.ts";
import { CustomBlending, DoubleSide, Float32BufferAttribute, GLSL3, Group, InstancedBufferGeometry, LessEqualDepth, Mesh, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, SrcAlphaFactor, type Camera, type IUniform, type Object3D, type WebGLRenderer } from "three";
import type { AxisView } from "../axis-camera.ts";
import { automaticPhone, strained } from "../quality.ts";
import { makeDepthMaterial, type ShadowCaster } from "../sun-shadow-pass.ts";
import { Cast } from "./cast.ts";
import { clipOf, Motions, onRide, showClip, sitsIn, sitting, sizeOf, type Shown } from "./figure.ts";
import { holding, notifyLibrary, SEEN_PX, type Figure, type Choice } from "./frame.ts";
import { LiveFrames } from "./live.ts";
import { NearPeople, type NearLimits } from "./near.ts";
import { BACK, HAND, type Held, type LibraryPerson, type PeopleData } from "./pack.ts";
import { Rows } from "./rows.ts";
import { crowdFragment, crowdVertex, shadowVertex, spotFragment, spotVertex } from "./shader.ts";
import { peopleTextures, pictureReader, textureBytes, type PeopleTextures, type PictureReader } from "./textures.ts";

const TALL = 1.75;
/** CSS pixels a person of 1.75 m stands: from here a near body, the full far body, the light one, the small one. Below, the least. */
export const NEAR_PX = 262, FULL_PX = 100, LIGHT_PX = 16, SMALL_PX = 5;
/** Who has a larger body keeps it a little past the line where others get it, so nobody at the line flips back and forth. */
export const BUFFER = 1.12;
/** The most bodies drawn of each size, however large the city: near ones are held by near.ts, then full, light, and all. */
export const MOST_FULL = 48, MOST_LIGHT = 600, MOST_ALL = 24_000;
/** The most the people take on the graphics card, bytes. */
export const MOST_BYTES = 80e6;
/** How many near bodies a phone holds, and how many stand there at once: the nearest first, as everywhere. */
export const PHONE_NEAR = [3, 14] as const;
/** Kinds of arms drawn at once, and how many bear them. */
const ARMS = [4, 64] as const;

/** How much larger than life somebody this tall on the canvas is drawn. `above`: the sine of how far the view looks down. */
export function grown(pixels: number, above: number): number {
  const t = Math.min(1, Math.max(0, (above - .2) / .35)), seen = SEEN_PX * t * t * (3 - 2 * t);
  return (1 + (seen / Math.max(pixels, .05)) ** 4) ** .25;
}

/** How tall somebody at a place stands on the canvas, CSS pixels; negative behind the eye. */
export function tallOn(view: AxisView, f: Pick<Figure, "x" | "y" | "z" | "unit">): number {
  const p = view.perspective;
  if (!p) return TALL * f.unit * view.scale;
  const [fx, fy, fz] = view.front, away = (p.eye[0]! - f.x) * fx + (p.eye[1]! - f.y - f.unit * .9) * fy + (p.eye[2]! - f.z) * fz;
  return away < -1.2 * f.unit ? -1 : TALL * f.unit * p.focal / Math.max(away, .3 * f.unit);
}

/** Is any part of somebody in the picture? */
export function inPicture(view: AxisView, f: Pick<Figure, "x" | "y" | "z" | "unit">): boolean {
  const p = view.perspective, { front, right, down, w, h } = view;
  if (!p) return true;
  const x = f.x - p.eye[0]!, y = f.y + .9 * f.unit - p.eye[1]!, z = f.z - p.eye[2]!, away = Math.max(0, -(x * front[0] + y * front[1] + z * front[2]));
  return Math.abs(x * right[0] + y * right[1] + z * right[2]) - .6 * f.unit <= away * w / 2 / p.focal && Math.abs(x * down[0] + y * down[1] + z * down[2]) - f.unit <= away * h / 2 / p.focal;
}

const shared = new WeakMap<readonly LibraryPerson[], number[][]>();
/** The corners the triangles of a body size take: one that is the same as an earlier one for everybody is worked out once. */
export function sharedCorners({ persons, shape }: PeopleData, level: 0 | 1 | 2 | 3, corners: number): number[] {
  let levelsOf = shared.get(persons);
  if (!levelsOf) shared.set(persons, levelsOf = []);
  const known = levelsOf[level];
  if (known) return known;
  const same = (i: number, j: number): boolean => persons.every(({ levels }) => {
    const [first, count] = levels[level], a = (first + i) * 8, b = (first + j) * 8;
    if (i >= count) return true;
    for (let part = 0; part < 8; part++) if (shape[a + part] !== shape[b + part]) return false;
    return true;
  });
  return levelsOf[level] = Array.from({ length: corners }, (_, i) => { let j = 0; while (j < i && !same(i, j)) j++; return j; });
}

export class LibraryCrowd {
  private readonly textures: PeopleTextures; private readonly reader: PictureReader;
  private readonly cast: Cast; private readonly canvas: EventTarget;
  /** Who had the full (1) or the near body (2) in the last frame. */
  private had = new Map<string, 1 | 2>();
  private readonly motions = new Motions();
  /** For the largest size, which may sit in a shape of its own (pack.ts), and for all the rest. */
  private readonly solids: readonly RawShaderMaterial[]; private readonly shades: readonly RawShaderMaterial[];
  private readonly spotMaterials: readonly RawShaderMaterial[];
  readonly sizes: readonly Rows[]; private readonly things: Rows; private readonly spots: readonly Mesh[]; private readonly under: Rows; private readonly marks = new InstancedBufferGeometry();
  readonly near: NearPeople; private readonly arms: NearPeople; private readonly live: LiveFrames;
  private readonly data: PeopleData; private readonly house: NearLimits[2];
  private readonly shown: Shown = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };
  private built = false; private failed = false; private ready = false; private lastPx = -1; private lastGrown = 1;

  constructor(data: PeopleData, city: Readonly<Record<string, IUniform>>, renderer: WebGLRenderer, camera: Camera, reader = pictureReader(renderer), near?: NearLimits) {
    // Compiles what a mesh draws with, beside the page's own work.
    const build = async (object: Object3D): Promise<unknown> => renderer.compileAsync(object, camera);
    this.data = data; this.reader = reader; this.cast = new Cast(data.persons); this.canvas = renderer.domElement;
    this.canvas.addEventListener("webglcontextrestored", this.restore);
    const phone = automaticPhone();
    // A full house has finished bodies for everybody near: the shared picture is only for people further off.
    this.textures = peopleTextures(data, reader, notifyLibrary, phone || !!near);
    const own = { motionMap: { value: this.textures.motion }, shapeMap: this.textures.shape, shapeSpan: { value: [...data.span] },
      picture: this.textures.picture, zones: this.textures.zones };
    const solid = (seats: boolean): RawShaderMaterial => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: crowdVertex(false, seats), fragmentShader: crowdFragment(false), uniforms: { ...city, ...own }, side: DoubleSide, depthFunc: LessEqualDepth });
    const kinds = data.persons.some((p) => p.seats) ? [true, false] : [false];
    this.solids = kinds.map(solid);
    this.shades = kinds.map((seats) => makeDepthMaterial(shadowVertex(false, seats), { sunLightMatrix: city["sunLightMatrix"]!, ...own }));
    const most = (level: 0 | 1 | 2 | 3): number => Math.max(...data.persons.map((p) => p.levels[level][1]));
    this.sizes = ([0, 1, 2, 3] as const).map((level) => new Rows(most(level), this.solids.at(level ? -1 : 0)!, level > 1 ? sharedCorners(data, level, most(level)) : undefined));
    this.things = new Rows(Math.max(...data.things.map(([, n]) => n)), this.solids.at(-1)!);
    this.under = new Rows(4, this.solids.at(-1)!);
    for (const geometry of [this.under.geometry, this.marks]) {
      geometry.setAttribute("corner", new Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2)); geometry.setIndex([0, 1, 2, 0, 2, 3]);
      geometry.setDrawRange(0, 6);
    }
    this.spotMaterials = [0, 1, 2].map((foot) => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: spotVertex(foot === 2), fragmentShader: spotFragment, side: DoubleSide,
      uniforms: { eyeDepth: city["eyeDepth"]!, sunLightMatrix: city["sunLightMatrix"]!, sunShadowMap: city["sunShadowMap"]!, sunShadowParams: city["sunShadowParams"]!, sunGrade: city["sunGrade"]!, sunEvening: city["sunEvening"]!, motionMap: own.motionMap, spotFoot: { value: foot } }, depthWrite: false, depthFunc: LessEqualDepth,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor }));
    this.spots = this.spotMaterials.map((m, foot) => { const mesh = new Mesh(foot === 2 ? this.marks : this.under.geometry, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; return mesh; });
    this.near = new NearPeople(own.motionMap, city, build, reader, data.joints, near ?? (phone ? PHONE_NEAR : undefined)); this.house = near?.[2];
    this.arms = new NearPeople(own.motionMap, city, build, reader, data.joints, ARMS);
    this.live = new LiveFrames(data, this.textures.motion);
    const all = new Group();
    all.add(this.sizes[0]!.mesh.clone(), this.sizes[1]!.mesh.clone(), ...this.shades.map((m) => new Mesh(this.under.geometry, m)), ...this.spots.map((m) => m.clone()));
    void build(all).then(() => { this.built = true; notifyLibrary(); }, () => { this.failed = true; this.textures.dispose(); notifyLibrary(); });
  }

  /** After a graphics reset everybody is drawn as before this crowd came, until the card holds its pictures again. */
  private readonly restore = (): void => {
    if (this.failed) return;
    this.textures.again(); this.live.restore();
    this.ready = false;
    this.leave();
    notifyLibrary();
  };
  private leave(): void { if (holding.get(this.canvas) === this.data) holding.delete(this.canvas); }

  /** The person an id is, the same all day. */
  who(f: Pick<Figure, "id" | "profile" | "child" | "wears" | "formal" | "among">): Choice { return f.wears ?? this.cast.who(f); }

  /** Puts everybody of a frame on `list` and, where bodies cast shadows, on `casters`. `seconds` is the city's clock of
   *  small movements. Tells whether somebody near enough to see breathe was drawn. */
  emit(figures: readonly Figure[], view: AxisView, seconds: number, list: Object3D[], casters: ShadowCaster[] | null): boolean {
    const failed = this.failed || this.textures.failed();
    const promoted = !this.ready && !failed && this.built && this.textures.ready();
    if (promoted) { this.ready = true; holding.set(this.canvas, this.data); notifyLibrary(); }
    if (!figures.length || failed) return promoted || (!this.ready && !failed);
    const clock = performance.now() / 1000, above = view.front[1], { things } = this.data;
    for (const rows of this.rows()) rows.begin();
    this.near.begin(view); this.arms.begin(view); this.live.begin();
    const large: { f: Figure; px: number }[] = [];
    let all = 0;
    this.lastPx = -1;
    for (const f of figures) {
      const px = tallOn(view, f);
      if (px < 0) continue;
      if (all++ === MOST_ALL) break;
      if (px >= LIGHT_PX) large.push({ f, px }); else this.smallest(f, px, above, seconds);
    }
    // The nearest first: they take the larger bodies until those are given out.
    const plain = strained();
    const { had } = this, has = new Map<string, 1 | 2>(), kept = (id: string, body: 1 | 2): number => (had.get(id) ?? 0) >= body ? BUFFER : 1;
    large.sort((a, b) => b.px * kept(b.f.id, 1) - a.px * kept(a.f.id, 1));
    this.cast.settle(large.slice(0, MOST_LIGHT).filter(({ f }) => !f.wears).map(({ f }) => f));
    large.forEach(({ f, px }, place) => {
      if (place >= MOST_LIGHT) return this.smallest(f, px, above, seconds);
      const c = this.who(f), own = f.pose && this.live.add(f.pose), { now, before, left } = own ? { now: own, before: own, left: 0 } : this.motions.show(f, c, seconds, clock), size = c.size * grown(px, above);
      this.bear(f, size);
      if (!onRide(f.act) && !own) this.under.add(f, c, size, now, before, left, 0, 0); // no foot on the ground
      for (const [bone, held] of [[HAND, now.hand], [BACK, now.back]] as readonly [number, Held | undefined][])
        if (held) this.things.add(f, c, size, now, before, 0, ...things[held[0]]!, bone, held[2]);
      const { house } = this, seen = !!house && inPicture(view, f);
      if (!plain && px * kept(f.id, 2) >= NEAR_PX && (!house || seen) && this.near.add(f, c, size, now, before, left)) { has.set(f.id, 2); return; }
      const level = px * kept(f.id, 1) >= FULL_PX * BUFFER && this.sizes[0]!.count < (house?.full ?? MOST_FULL) && (!house || seen) ? 0 : 1;
      if (!level) has.set(f.id, 1);
      this.sizes[level]!.add(f, c, size, now, before, left, ...sizeOf(c.person, level, sitting(now, before, left)));
    });
    this.had = has;
    this.motions.sweep(clock);
    if (this.under.send()) list.push(this.spots[0]!, this.spots[1]!);
    // The spots under the smallest stand in the rows of their bodies.
    const { count, geometry } = this.sizes[3]!;
    if (count) list.push(this.spots[2]!);
    if (this.marks.attributes["personAt"] !== geometry.attributes["personAt"]) {
      this.marks.dispose(); // Longer rows: the card forgets how many there were.
      for (const name of ["personAt", "personTurn"]) this.marks.setAttribute(name, geometry.attributes[name]!);
    }
    this.marks.instanceCount = count;
    for (const rows of [...this.sizes, this.things]) if (rows.send()) {
      list.push(rows.mesh);
      casters?.push({ geometry: rows.geometry, instanced: true, material: this.shades.at(rows === this.sizes[0] ? 0 : -1)! });
    }
    this.near.emit(list, casters); this.arms.emit(list, casters); this.live.send();
    return large.length > 0;
  }

  waiting(): boolean { return !this.failed && !this.textures.failed() && (!this.ready || this.near.waiting() || this.arms.waiting()); }

  /** What somebody a scene has posed bears: one body for all sizes of theirs. */
  private bear(f: Figure, size: number): void {
    const shown = f.bears && this.live.add(f.bears.pose);
    if (shown) this.arms.add(f, f.bears!.wears, size, shown, shown, 0);
  }

  private rows(): readonly Rows[] { return [...this.sizes, this.things, this.under]; }

  /** Somebody too small to see a change of motion: nothing about them is kept. */
  private smallest(f: Figure, px: number, above: number, seconds: number): void {
    const c = this.who(f), level = px >= SMALL_PX ? 2 : 3, own = f.pose && this.live.add(f.pose), shown = own ?? this.shown, [first, corners] = sizeOf(c.person, level, own ? 0 : sitsIn(f.act, 0));
    if (own) this.bear(f, c.size);
    else if (level === 2) showClip(clipOf(c, f.act), c, seconds, f.stride / (f.unit * c.size), shown, pedalAngle(f));
    else shown.a = shown.b = (onRide(f.act) ? clipOf(c, f.act) : c.person.clips["stand"]!)[0]; // Legs of one block do not walk.
    if (px !== this.lastPx) this.lastGrown = grown(this.lastPx = px, above);
    const size = c.size * this.lastGrown;
    if (level === 2 && !onRide(f.act) && !own) this.under.add(f, c, size, shown, shown, 0, 0, 0);
    this.sizes[level]!.add(f, c, size, shown, shown, 0, first, corners);
  }

  /** What all bodies, hair, motions and pictures take on the card together: never over MOST_BYTES. */
  bytes(): number {
    const { motion, shape, picture, zones } = this.textures;
    return [motion, shape.value, picture.value, zones.value].reduce((all, t) => all + textureBytes(t), 0) + this.rows().reduce((all, r) => all + r.bytes(), 0) + this.near.bytes() + this.arms.bytes();
  }

  dispose(): void {
    this.canvas.removeEventListener("webglcontextrestored", this.restore);
    this.leave();
    for (const rows of this.rows()) rows.dispose();
    for (const part of [...this.solids, ...this.shades, ...this.spotMaterials, this.marks, this.textures, this.near, this.arms, this.reader]) part.dispose();
  }
}

import type { BodyTraffic } from "./body-parts.ts";
import { DataTexture, NearestFilter, Quaternion, Vector3, Vector4, RGBAIntegerFormat, ShortType, type Camera, type IUniform, type Object3D, type RawShaderMaterial, type Scene, type WebGLRenderer } from "three";
import { loadResidentBody } from "./library/index.ts";
import { clothes, Spectacles } from "./flat-apparel.ts";
import { primeRoom } from "./flat-fade.ts";
import { mattressTop } from "./flat-furniture.ts";
import { HeldProps, placeProp, propFrame } from "./flat-props.ts";
import { poseResident, tuckedIn, type ResidentDraw } from "./flat-rig.ts";
import type { TrafficItem } from "./scene-input.ts";
import { smooth } from "../../core/index.ts";
import type { BedMotion, OpenFlat } from "../layout/index.ts";

interface Build { file: string; tall: boolean; day: number; night: number }
// Bind to the assigned character, never a person's display name or their order on the floor.
const wardrobe = new Map<string, Build>([
  ["almagro/mara", { file: "jumper-white", tall: false, day: 0x427aa4, night: 0x857186 }],
  ["almagro/julian", { file: "jumper-beige", tall: true, day: 0x8d8174, night: 0x968577 }],
]);
export const isFlatResident = (character?: string): boolean => !!character && wardrobe.has(character);
const still = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };
const natural = 0x808080;

class Resident {
  private readonly data = new Int16Array(67 * 8);
  private readonly motion = new DataTexture(this.data, 134, 1, RGBAIntegerFormat, ShortType);
  private body: Awaited<ReturnType<typeof loadResidentBody>>;
  private gone = false;
  private warmState: "loading" | "loaded" | "compiling" | "compiled" | "primed" = "loading";
  private readonly canCompile: boolean;
  private readonly foam = { value: 0 };
  private readonly eyelids = { value: 0 };
  private readonly sleeping = { value: 0 };
  readonly feet = [new Vector4(), new Vector4()];
  private readonly sole = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly glasses = new Spectacles();
  private size = 0;
  private readonly props = new HeldProps();
  private held?: { item: TrafficItem; draw: ResidentDraw; floor: number };
  private readonly requested = performance.now();
  failed = false;
  private wearing: TrafficItem | undefined;
  readonly build: Build;

  constructor(build: Build, uniforms: Record<string, IUniform>, renderer: WebGLRenderer) {
    this.build = build;
    this.canCompile = typeof renderer.compileAsync === "function";
    this.motion.minFilter = this.motion.magFilter = NearestFilter;
    this.motion.internalFormat = "RGBA16I";
    const own = { ...uniforms, motionMap: { value: this.motion }, strandPixel: { value: .001 } };
    void loadResidentBody(build.file, own, renderer).then(body => {
      if (this.gone) body?.dispose();
      else if (body) {
        clothes(body.rows.mesh, this.sleeping, build.tall, this.foam, this.eyelids);
        this.body = body;
        this.warmState = this.canCompile ? "loaded" : "primed";
      } else this.failed = true;
    }, () => { this.failed = true; });
  }

  ready(): boolean {
    if (this.body?.ready() && this.warmState === "primed") return true;
    if (!this.body && performance.now() - this.requested > 15000) this.failed = true;
    return false;
  }

  warmStep(renderer: WebGLRenderer, camera: Camera, probe: Scene): "wait" | "work" | "done" {
    if (this.failed) return "done";
    if (this.warmState === "primed") return "done";
    if (!this.body?.ready()) return "wait";
    if (this.warmState === "compiling") return "wait";
    if (this.warmState === "loaded") {
      this.warmState = "compiling";
      probe.children = [this.body.rows.mesh];
      let p: Promise<unknown>;
      try { p = renderer.compileAsync(probe, camera); } finally { probe.children = []; }
      void p.then(() => { if (!this.gone) this.warmState = "compiled"; }, () => { if (!this.gone) this.warmState = "compiled"; });
      return "work";
    }
    const { rows } = this.body;
    const saved = rows.count;
    rows.begin();
    rows.add({ id: "", act: "stand", room: 1, stride: 0, x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: .001 },
      { inks: [natural, natural, natural, natural] }, 1, still, still, 0, 0, 0);
    rows.send();
    probe.children = [rows.mesh];
    try {
      primeRoom(renderer, camera, probe, rows.mesh);
    } finally {
      probe.children = [];
      rows.begin();
      rows.geometry.instanceCount = saved;
    }
    this.warmState = "primed";
    return "work";
  }

  show(item: TrafficItem, draw: ResidentDraw, sleeping: boolean, seconds: number, floor: number): Object3D | undefined {
    if (!this.ready()) return;
    const { at, turn, scale } = item;
    if (draw.prop) this.held = { item, draw, floor };
    else delete this.held;
    this.wearing = !this.build.tall && !sleeping ? item : undefined;
    this.sleeping.value = Number(sleeping);
    this.eyelids.value = Number(draw.blink);
    const wash = seconds % 18;
    this.foam.value = draw.targets?.palms ? smooth(3, 4, wash) - smooth(8.7, 10, wash) : 0;
    this.size = scale * poseResident(this.data, draw, this.build.tall);
    // Take the centre of each sole through the same packed ankle pose as the mesh.
    for (let i = 0; i < 2; i++) {
      const o = (61 + i * 3) * 8, sign = i ? -1 : 1, foot = this.feet[i]!;
      const p = this.sole.set(sign * (this.build.tall ? .195 : .168), 0, this.build.tall ? .039 : .052);
      p.applyQuaternion(this.rotation.fromArray(this.data, o).normalize());
      p.x += this.data[o + 4]! * 4 / 32767;
      p.y += this.data[o + 5]! * 4 / 32767;
      p.z += this.data[o + 6]! * 4 / 32767;
      p.multiplyScalar(this.size);
      if (Math.abs(at[1]! + p.y - floor) > .086 * this.size) foot.set(0, 0, 0, 0);
      else foot.set(at[0]! + p.x * turn[1]! + p.z * turn[0]!, at[2]! - p.x * turn[0]! + p.z * turn[1]!, turn[0]!, turn[1]!);
    }
    this.motion.needsUpdate = true;
    const { rows } = this.body!;
    rows.begin();
    rows.add({ id: draw.id, act: "stand", room: 1, stride: 0, x: at[0]!, y: at[1]!, z: at[2]!,
      ahead: turn[0]!, across: turn[1]!, unit: this.size },
    { inks: [natural, natural, sleeping ? this.build.night : this.build.day, sleeping ? 0x7d7575 : natural] }, 1, still, still, 0, 0, 0);
    rows.send();
    return rows.mesh;
  }

  accessories(list: Object3D[], material: RawShaderMaterial): void {
    if (this.held) {
      const { item, draw, floor } = this.held;
      const prop = draw.prop!, unit = item.scale * draw.metre!;
      const seat = prop === "book" ? mattressTop : .42;
      const mesh = this.props.get(prop, material);
      placeProp(mesh, item, unit, floor, propFrame(prop, draw.time, seat));
      list.push(mesh);
    }
    if (this.wearing) this.glasses.show(list, material, this.wearing, this.data, this.size);
  }

  dispose(): void { this.props.dispose(); this.glasses.dispose(); this.gone = true; this.motion.dispose(); this.body?.dispose(); }
}

export class FlatPeople {
  private readonly worn = new Map<string, Resident>();
  private readonly shown = new Map<string, { body: Object3D; resident: Resident }>();

  load(material: RawShaderMaterial, renderer: WebGLRenderer): void {
    for (const [key, build] of wardrobe) if (!this.worn.has(key))
      this.worn.set(key, new Resident(build, material.uniforms, renderer));
  }

  warmStep(renderer: WebGLRenderer, camera: Camera, probe: Scene): boolean {
    let waiting = false;
    for (const resident of this.worn.values()) {
      const state = resident.warmStep(renderer, camera, probe);
      if (state === "work") return true;
      if (state === "wait") waiting = true;
    }
    return waiting;
  }

  releaseOne(): boolean {
    const first = this.worn.entries().next();
    if (first.done) return true;
    const [key, person] = first.value;
    person.dispose();
    this.worn.delete(key);
    this.shown.clear();
    return this.worn.size === 0;
  }

  get ready(): boolean {
    return this.worn.size === wardrobe.size && [...this.worn.values()].every(resident => resident.ready());
  }

  get failed(): boolean { return [...this.worn.values()].some(resident => resident.failed); }
  showing(id: string): boolean { return this.shown.has(id); }

  update(items: readonly TrafficItem[], sleeping: ReadonlyMap<string, BedMotion>, seconds: number, flat: OpenFlat): readonly TrafficItem[] {
    this.shown.clear();
    return items.filter(item => {
      const draw = item.character;
      if (!((item.roomLight ?? 0) & 4)) return true;
      // The close body carries its own props.
      if (!draw) return !this.shown.has((item as BodyTraffic).id ?? "");
      if (this.shown.has(draw.id)) return false;
      const build = wardrobe.get(draw.character);
      if (!build) return true;

      const sleep = sleeping.get(draw.id);
      // A person occupies their own lane, without the inward offset of the smaller fallback.
      const shift = sleep?.cover.offset ? .125 * item.scale * sleep.side * (1 - smooth(.43, .69, sleep.exit)) : 0;
      const bed = flat.beds[0]!.plan.keeper;

      const body = this.worn.get(draw.character)?.show(shift ? { ...item, at: [item.at[0]! - shift * item.turn[1]!,
        item.at[1]!, item.at[2]! + shift * item.turn[0]!] } : item, sleep ? tuckedIn(draw, sleep) : draw, !!sleep || !!flat.pyjamas?.has(draw.id), seconds, bed.at[1] - bed.cover.height);
      if (!body) return true;
      this.shown.set(draw.id, { body, resident: this.worn.get(draw.character)! });
      return false;
    });
  }

  emit(list: Object3D[], material: RawShaderMaterial): void {
    const feet = material.uniforms["homeFeet"]?.value as Vector4[] | undefined;
    let count = 0;
    for (const { body, resident } of this.shown.values()) {
      if (feet) for (const foot of resident.feet) feet[count++]?.copy(foot);
      list.push(body);
      resident.accessories(list, material);
    }
    if (feet) while (count < feet.length) feet[count++]!.set(0, 0, 0, 0);
  }

  dispose(): void {
    for (const person of this.worn.values()) person.dispose();
    this.worn.clear(); this.shown.clear();
  }
}

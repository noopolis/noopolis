import type { BodyTraffic } from "./body-parts.ts";
import { DataTexture, NearestFilter, Quaternion, Vector3, Vector4, RGBAIntegerFormat, ShortType, type Camera, type IUniform, type Object3D, type RawShaderMaterial, type Scene, type WebGLRenderer } from "three";
import { loadResidentBody } from "./library/index.ts";
import type { HomeResident } from "./library/split.ts";
import { clothes, Spectacles, type ApparelStyle } from "./flat-apparel.ts";
import { primeRoom } from "./flat-fade.ts";
import { mattressTop } from "./flat-furniture.ts";
import { HeldProps, placeProp, propFrame } from "./flat-props.ts";
import { poseResident, tuckedIn, type ResidentDraw } from "./flat-rig.ts";
import type { TrafficItem } from "./scene-input.ts";
import { smooth } from "../../core/index.ts";
import type { BedMotion, OpenFlat } from "../layout/index.ts";

interface Build { file: string; tall: boolean; day: number; night: number; home?: HomeResident }
// Bind to the assigned character, never a person's display name or their order on the floor.
const wardrobe = new Map<string, Build>([
  ["almagro/mara", { file: "jumper-white", tall: false, day: 0x427aa4, night: 0x857186 }],
  ["almagro/julian", { file: "jumper-beige", tall: true, day: 0x8d8174, night: 0x968577 }],
]);
// Calm cotton night T-shirt and pyjama trouser pairs (linear RGB).
const nightwear: readonly (readonly [readonly [number, number, number], readonly [number, number, number]])[] = [
  [[.14, .21, .27], [.10, .14, .20]],
  [[.34, .24, .22], [.22, .17, .20]],
  [[.19, .26, .23], [.13, .17, .17]],
  [[.28, .25, .21], [.17, .16, .15]],
  [[.22, .20, .28], [.14, .14, .20]],
  [[.32, .29, .25], [.16, .19, .23]],
];
const nightPair = (id: string) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return nightwear[(h >>> 0) % nightwear.length]!;
};
export const isFlatResident = (character?: string): boolean =>
  !!character && (wardrobe.has(character) || character.startsWith("library:"));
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

  constructor(build: Build, uniforms: Record<string, IUniform>, renderer: WebGLRenderer, joints?: readonly string[]) {
    this.build = build;
    this.canCompile = typeof renderer.compileAsync === "function";
    this.motion.minFilter = this.motion.magFilter = NearestFilter;
    this.motion.internalFormat = "RGBA16I";
    const own = { ...uniforms, ...(uniforms["viewEye"] ? {} : uniforms["skyEye"] ? { viewEye: uniforms["skyEye"] } : {}), motionMap: { value: this.motion }, strandPixel: { value: .001 } };
    const req = build.home
      ? loadResidentBody(build.file, own, renderer, joints, build.tall)
      : loadResidentBody(build.file, own, renderer);
    void req.then(body => {
      if (this.gone) body?.dispose();
      else if (body) {
        let style: ApparelStyle | undefined;
        if (build.home && body.metrics) {
          const [shirt, pant] = nightPair(build.home.id);
          style = { metrics: body.metrics, skin: build.home.skin, hair: build.home.hair, shirt, pant };
        }
        clothes(body.rows.mesh, this.sleeping, build.tall, this.foam, this.eyelids, style, body.metrics);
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
    const { at, turn, scale } = item, home = this.build.home, metrics = home ? this.body!.metrics : undefined;
    if (draw.prop) this.held = { item, draw, floor };
    else delete this.held;
    this.wearing = !home && !this.build.tall && !sleeping ? item : undefined;
    this.sleeping.value = Number(sleeping);
    this.eyelids.value = Number(draw.blink);
    const wash = seconds % 18;
    this.foam.value = draw.targets?.palms ? smooth(3, 4, wash) - smooth(8.7, 10, wash) : 0;
    this.size = scale * poseResident(this.data, draw, this.build.tall, metrics, home?.choice.size);
    const ankle = metrics?.ankleX ?? (this.build.tall ? .195 : .168);
    // Take the centre of each sole through the same packed ankle pose as the mesh.
    for (let i = 0; i < 2; i++) {
      const o = (61 + i * 3) * 8, sign = i ? -1 : 1, foot = this.feet[i]!;
      const p = this.sole.set(sign * ankle, 0, this.build.tall ? .039 : .052);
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
    const inks = home ? home.choice.inks
      : [natural, natural, sleeping ? this.build.night : this.build.day, sleeping ? 0x7d7575 : natural] as const;
    rows.add({ id: draw.id, act: "stand", room: 1, stride: 0, x: at[0]!, y: at[1]!, z: at[2]!,
      ahead: turn[0]!, across: turn[1]!, unit: this.size },
    { inks }, 1, still, still, 0, 0, 0);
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
  private wanted = new Set<string>();

  expect(roster: ReadonlyMap<string, HomeResident> | undefined): void {
    this.wanted.clear();
    for (const id of roster?.keys() ?? []) this.wanted.add("library:" + id);
  }

  load(material: RawShaderMaterial, renderer: WebGLRenderer): void {
    for (const [key, build] of wardrobe) if (!this.worn.has(key))
      this.worn.set(key, new Resident(build, material.uniforms, renderer));
  }

  sync(roster: ReadonlyMap<string, HomeResident> | undefined, joints: readonly string[] | undefined,
    material: RawShaderMaterial, renderer: WebGLRenderer): void {
    this.expect(roster);
    for (const [id, home] of roster ?? []) {
      const key = "library:" + id;
      const existing = this.worn.get(key);
      if (existing && existing.build.file === home.choice.person.id) continue;
      existing?.dispose();
      const build: Build = { file: home.choice.person.id, tall: home.choice.person.sex === "m", day: natural, night: natural, home };
      this.worn.set(key, new Resident(build, material.uniforms, renderer, joints));
    }
    for (const [key, person] of this.worn) {
      if (!key.startsWith("library:") || this.wanted.has(key)) continue;
      person.dispose();
      this.worn.delete(key);
    }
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

  readyFor(flat: OpenFlat): boolean {
    if (flat.lockdown) return this.worn.size >= wardrobe.size && [...wardrobe.keys()].every(k => this.worn.get(k)?.ready());
    if (!flat.residents) return true;
    return [...this.wanted].every(k => this.worn.get(k)?.ready());
  }

  get ready(): boolean {
    return this.worn.size >= wardrobe.size && [...wardrobe.keys()].every(k => this.worn.get(k)?.ready());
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
      const resident = this.worn.get(draw.character);
      if (!resident) return true;

      const sleep = sleeping.get(draw.id);
      // A person occupies their own lane, without the inward offset of the smaller fallback.
      const shift = !resident.build.home && sleep?.cover.offset ? .125 * item.scale * sleep.side * (1 - smooth(.43, .69, sleep.exit)) : 0;
      const bed = flat.beds.find(s => s.plan.berths.some(b => b.id === draw.id))?.plan.keeper ?? flat.beds[0]?.plan.keeper;
      const floor = bed ? bed.at[1] - bed.cover.height : item.at[1]!;
      const body = resident.show(shift ? { ...item, at: [item.at[0]! - shift * item.turn[1]!,
        item.at[1]!, item.at[2]! + shift * item.turn[0]!] } : item, sleep ? tuckedIn(draw, sleep) : draw, !!sleep || !!flat.pyjamas?.has(draw.id), seconds, floor);
      if (!body) return true;
      this.shown.set(draw.id, { body, resident });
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
    this.worn.clear(); this.shown.clear(); this.wanted.clear();
  }
}

import type { loadHeadFile } from "#real-heads";
import { BodyContacts } from "./flat-contact.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { DataTexture, NearestFilter, RGBAIntegerFormat, ShortType, Vector3, Vector4, type Camera, type IUniform, type Mesh, type Object3D, type RawShaderMaterial, type Scene, type WebGLRenderer } from "three";
import { loadResidentBody, type NearResident } from "./library/index.ts";
import type { ResidentMetrics } from "./library/near.ts";
import type { HomeResident } from "./library/split.ts";
import { armTwist, residentClothes, updateHands } from "./flat-body.ts";
import { clothes, fittedRims, giveWay, nightStyle, shareRoomLight, skirtSeat, Spectacles } from "./flat-apparel.ts";
import { primeRoom } from "./flat-fade.ts";
import { sockDrop, walkingDrop } from "./flat-socks.ts";
import { mattressTop } from "./flat-furniture.ts";
import { Attention, between, breathAt, heavyLids } from "./flat-life.ts";
import { HeldProps, placeProp, propFrame } from "./flat-props.ts";
import { poseResident, tuckedIn, type ResidentDraw } from "./flat-rig.ts";
import type { RealHeads, Wearer } from "./heads/index.ts";
import { phoneTier } from "./quality.ts";
import type { TrafficItem } from "./scene-input.ts";
import { clearRetryPause, nextRetryAt, nowMs, smooth } from "../../core/index.ts";
import { begin, PATIENCE_MS } from "./flat-patience.ts";
import { notifyLibrary } from "./library/frame.ts";
import { pillowOutline } from "./sleep-joints.ts";
import type { SleeperMotion } from "./sleep-poses.ts";
import { linenFrame, type OpenFlat, type Triple } from "../layout/index.ts";

interface Build {
  file: string; tall: boolean; day: number; night: number; home?: HomeResident;
  /** The bare skin above this height (metres) belongs to a real head. Without it the whole body stays. */
  neck?: number;
  /** The top of what stays of a stiff collar in bed. */
  collar?: number;
}
// Bind to the assigned character, never a person's display name or their order on the floor.
const wardrobe = new Map<string, Build>([
  ["almagro/mara", { file: "jumper-white", tall: false, day: 0x427aa4, night: 0x857186, neck: 1.39, collar: 1.425 }],
  ["almagro/julian", { file: "jumper-beige", tall: true, day: 0x8d8174, night: 0x968577, neck: 1.35 }],
]);
export const tallResident = (character?: string, home?: HomeResident): boolean =>
  home ? home.choice.person.sex === "m" : wardrobe.get(character ?? "")?.tall ?? true;
export const isFlatResident = (character?: string): boolean =>
  !!character && (wardrobe.has(character) || character.startsWith("library:"));
const still = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };
const natural = 0x808080;
/** A skin tone (1 as made) in the numbers of the library's inks. */
const inkOf = (tone: Vector3): number => tone.toArray().reduce((ink, t, i) => ink | Math.min(255, Math.round(128 * Math.sqrt(t))) << 8 * i, 0);

type Worn = NearResident & { metrics?: ResidentMetrics };
class Resident {
  private outline?: ReturnType<typeof pillowOutline>;
  private readonly data = new Int16Array(67 * 8);
  private readonly motion = new DataTexture(this.data, 134, 1, RGBAIntegerFormat, ShortType);
  private body: Worn | undefined;
  /** Whether they may wear their own clothes, which have no head: only with a real head. */
  readonly headed: boolean;
  private dressed = false;
  private gone = false;
  private warmState: "loading" | "loaded" | "compiling" | "compiled" | "primed" = "loading";
  private readonly canCompile: boolean;
  private readonly foam = { value: 0 };
  private readonly eyelids = { value: 0 };
  private readonly air = { value: 0 };
  private readonly attention = new Attention();
  private readonly sleeping = { value: 0 };
  readonly contacts = new BodyContacts();
  private readonly glasses = new Spectacles();
  private size = 0;
  private readonly props = new HeldProps();
  private held?: { item: TrafficItem; draw: ResidentDraw; floor: number };
  failed = false;
  /** From when on they may be asked for again. */
  again?: number;
  /** A later try: the page does not paint on for it, it goes on by the news of its own steps. */
  private later: boolean;
  private readonly pause: string | undefined;
  private left = PATIENCE_MS;
  private limit?: { timer: ReturnType<typeof setTimeout>; since: number };
  private wearing: TrafficItem | undefined;
  private readonly headless = { value: 0 };
  private readonly tone = new Vector3(1, 1, 1);
  /** What a real head needs to know of the body it sits on. */
  wearer: Wearer | undefined;
  private readonly hemSeat = new Vector3();
  private readonly twist: ReturnType<typeof armTwist>;
  readonly build: Build;
  constructor(build: Build, uniforms: Record<string, IUniform>, renderer: WebGLRenderer, headed: boolean, joints?: readonly string[], pause?: string, later = false, read?: typeof loadHeadFile) {
    this.twist = armTwist(build.tall);
    this.headed = headed; this.build = build; this.pause = pause; this.later = later;
    this.canCompile = typeof renderer.compileAsync === "function";
    this.motion.minFilter = this.motion.magFilter = NearestFilter;
    this.motion.internalFormat = "RGBA16I";
    this.motion.needsUpdate = true; // on the card before the first warming draw, which reads whole numbers
    const own = { ...uniforms, ...(uniforms["viewEye"] ? {} : uniforms["skyEye"] ? { viewEye: uniforms["skyEye"] } : {}), motionMap: { value: this.motion }, strandPixel: { value: .001 } };
    const library = (): Promise<Worn | undefined> => build.home
      ? loadResidentBody(build.file, own, renderer, joints, build.tall)
      : loadResidentBody(build.file, own, renderer);
    const start = !headed ? library : async (): Promise<Worn | undefined> => {
      const made = await residentClothes(build.file, { ...own, ...this.twist.uniforms, hemSeat: { value: this.hemSeat }, nearLimb: { value: this.contacts.segments } }, phoneTier(), read).catch(() => undefined);
      this.dressed = !!made;
      return made ?? (this.gone ? undefined : library());
    };
    void this.load(() => begin(renderer, build.file, start, (work) => work.then((body) => body?.over))).catch(() => { this.fail(); });
  }

  private async load(start: () => Promise<Worn | undefined>): Promise<void> {
    this.wait();
    const { build } = this, body = await start();
    if (this.gone || this.failed) { body?.dispose(); return; }
    if (!body) { this.fail(); return; }
    // From here on it is given back by `fail` or `dispose`, whatever happens to it.
    this.body = body;
    clothes(body.rows.mesh, this.sleeping, build.tall, this.foam, this.eyelids, nightStyle(build.home, body.metrics), body.metrics, this.dressed, this.air);
    if (build.neck) giveWay(body.rows.mesh, this.headless, build.neck, build.collar, this.dressed, build.tall);
    this.warmState = this.canCompile ? "loaded" : "primed";
    const came = await body.settled;
    if (this.gone || this.failed) return;
    if (came === false) { this.fail(); return; }
    this.came();
    notifyLibrary();
  }

  private wait(): void { this.limit = { timer: setTimeout(() => { this.fail(); }, Math.max(0, this.left)), since: nowMs() }; }
  private came(): void {
    if (!this.limit) return;
    clearTimeout(this.limit.timer); this.left -= nowMs() - this.limit.since;
    delete this.limit;
  }

  /** The one bad end of a try: all of it is given back, and the pause begins. */
  private fail(): void {
    if (this.gone || this.failed) return;
    this.came(); this.failed = true;
    this.release();
    if (this.pause) this.again = nextRetryAt(this.pause);
    notifyLibrary();
  }
  private release(): void { const { body } = this; this.body = undefined; body?.dispose(); }

  /** Nobody paints on for them. */
  get quiet(): boolean { return this.failed || this.later; }
  /** What the next painted frame does for them. */
  get next(): "wait" | "work" | "done" {
    if (this.failed || this.warmState === "primed") return "done";
    return this.body?.ready() && this.warmState !== "compiling" ? "work" : "wait";
  }

  ready(): boolean {
    if (!this.body?.ready() || this.warmState !== "primed") return false;
    if (this.later) { this.later = false; clearRetryPause(this.pause); }
    return true;
  }

  /** Whether a step was taken. */
  warmStep(renderer: WebGLRenderer, camera: Camera, probe: Scene): boolean {
    if (this.next !== "work" || !this.body) return false;
    if (this.warmState === "loaded") {
      this.warmState = "compiling";
      probe.children = [this.body.rows.mesh];
      let p: Promise<unknown>;
      try { p = begin(renderer, this.build.file + "/program", () => renderer.compileAsync(probe, camera)); } catch { this.fail(); return false; } finally { probe.children = []; }
      this.wait();
      void p.then(() => {
        if (this.gone || this.failed) return;
        this.came(); this.warmState = "compiled";
        notifyLibrary();
      }, () => { this.fail(); });
      return true;
    }
    const { rows } = this.body;
    const saved = rows.count;
    let drawn = false;
    rows.begin();
    rows.add({ id: "", act: "stand", room: 1, stride: 0, x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: .001 },
      { inks: [natural, natural, natural, natural] }, 1, still, still, 0, 0, 0);
    rows.send();
    probe.children = [rows.mesh];
    try {
      primeRoom(renderer, camera, probe, rows.mesh);
      drawn = true;
    } catch { /* A try that failed, like the others. */ } finally {
      probe.children = [];
      rows.begin();
      rows.geometry.instanceCount = saved;
    }
    if (drawn) this.warmState = "primed"; else this.fail();
    return drawn;
  }

  /** Turns the head to the other one while one of the two speaks. */
  listen(draw: ResidentDraw, other: Resident | undefined, seconds: number, voices: boolean): void {
    const amount = this.attention.at(draw.id, seconds, voices, !!draw.held), one = this.wearer, two = other?.wearer;
    if (amount && one && two && !draw.sleep) draw.heed = { toward: between(one, two), amount };
  }

  show(item: TrafficItem, draw: ResidentDraw, sleeping: boolean, seconds: number, floor: number): Mesh | undefined {
    if (!this.ready()) return;
    this.air.value = draw.air = draw.sleep || this.build.home ? 0 : breathAt(seconds, draw.id);
    const { turn, scale } = item, home = this.build.home, metrics = home ? this.body!.metrics : undefined;
    // On the way into the deep sofa the hands are still empty.
    if (draw.prop && (!draw.lounge || (draw.surfaces?.settled ?? 1) === 1)) this.held = { item, draw, floor };
    else delete this.held;
    this.wearing = !home && !this.build.tall && !sleeping ? item : undefined;
    this.sleeping.value = Number(sleeping);
    this.eyelids.value = Number(draw.blink);
    const wash = seconds % 18;
    this.foam.value = draw.targets?.palms ? smooth(3, 4, wash) - smooth(8.7, 10, wash) : 0;
    if (draw.sleep?.night) draw.outline = this.outline ??= pillowOutline(this.body!.rows.mesh, this.dressed ? this.build.tall : undefined);
    this.size = scale * poseResident(this.data, this.dressed ? { ...draw, fittedHands: true } : draw, this.build.tall, metrics, home?.choice.size);
    const drop = this.dressed && sleeping && !this.build.tall && draw.rest.kind !== "seated"
      ? (draw.sleep ? sockDrop(draw.sleep.exit) : walkingDrop(this.data)) * this.size : 0;
    const at = drop ? [item.at[0]!, item.at[1]! - drop, item.at[2]!] as Triple : item.at;
    if (drop && this.held) this.held.item = { ...item, at };
    if (this.dressed && !this.build.tall) skirtSeat(this.hemSeat, draw.surfaces, draw.metre ?? 1, this.size / scale);
    if (this.dressed) { this.twist.update(this.data); updateHands(this.body!, this.data, at, this.size); }
    this.contacts.update(this.data, at, turn, this.size, floor, this.build.tall, this.dressed, metrics?.ankleX);
    this.motion.needsUpdate = true;
    const { rows } = this.body!;
    rows.begin();
    const inks = home ? home.choice.inks
      : [this.dressed ? natural : inkOf(this.tone), natural, sleeping ? this.build.night : this.build.day, sleeping ? 0x7d7575 : natural] as const;
    rows.add({ id: draw.id, act: "stand", room: 1, stride: 0, x: at[0]!, y: at[1]!, z: at[2]!,
      ahead: turn[0]!, across: turn[1]!, unit: this.size },
      { inks }, 1, still, still, 0, 0, 0);
    rows.send();
    this.wearer = { id: draw.id, character: draw.character, data: this.data, at, ahead: turn[0]!, across: turn[1]!, size: this.size,
      blink: draw.blink && !draw.sleep, lids: draw.sleep ? heavyLids(draw.sleep.exit) : 0, asleep: !!draw.sleep && draw.blink, sees: draw.sees, heed: draw.heed?.amount ?? 0, busy: !!draw.grip || !!draw.targets?.palms, talk: draw.talk, bite: draw.frame?.bite, rims: this.wearing && fittedRims, gone: this.headless, tone: this.tone };
    return rows.mesh;
  }

  accessories(list: Object3D[], material: RawShaderMaterial): void {
    if (this.held) {
      const { item, draw, floor } = this.held;
      const prop = draw.prop!, unit = item.scale * draw.metre!;
      const seat = prop === "book" ? mattressTop : .42;
      const mesh = this.props.get(prop, material);
      placeProp(mesh, item, unit, floor, draw.frame ?? propFrame(prop, draw.time, seat, draw.lounge));
      list.push(mesh);
    }
    if (this.wearing) this.glasses.show(list, material, this.wearing, this.data, this.size, this.headless.value > .5);
  }

  /** `forget`: nobody asks for them again, so their pause ends too. */
  dispose(forget = true): void {
    this.came(); this.gone = true;
    if (forget && this.pause) clearRetryPause(this.pause);
    this.props.dispose(); this.glasses.dispose(); this.motion.dispose(); this.release();
  }
}

let rooms = 0;
export class FlatPeople {
  private readonly read: typeof loadHeadFile | undefined;
  constructor(read?: typeof loadHeadFile) { this.read = read; }
  /** The pauses of this room alone: never those of another canvas with the same person or file. */
  private readonly pause = `home:${++rooms}:`;
  private readonly worn = new Map<string, Resident>();
  private readonly shown = new Map<string, { body: Mesh; resident: Resident }>();
  private wanted = new Set<string>();
  expect(roster: ReadonlyMap<string, HomeResident> | undefined): void {
    this.wanted.clear();
    for (const id of roster?.keys() ?? []) this.wanted.add("library:" + id);
  }

  private heads: RealHeads | undefined;
  private askedHeads: "no" | "asked" | "failed" = "no";
  private seconds = 0;
  private minute: number | undefined;
  /** Counts how often the heads were let go: what arrives for an older visit is not taken. */
  private dropped = 0;

  load(material: RawShaderMaterial, renderer: WebGLRenderer): void {
    for (const [key, build] of wardrobe) {
      const old = this.worn.get(key), headed = this.askedHeads !== "failed" && !this.heads?.failed(key);
      const same = old?.build === build && old.headed === headed;
      if (old && same && (old.again === undefined || nowMs() < old.again)) continue;
      old?.dispose(!same);
      this.worn.set(key, new Resident(build, material.uniforms, renderer, headed, undefined, this.pause + key, same, this.read));
    }
    if (this.askedHeads !== "no") return;
    this.askedHeads = "asked";
    const drop = this.dropped;
    void import("./heads/index.ts").then(({ RealHeads: Heads }) => { if (drop === this.dropped) (this.heads = new Heads(renderer)).load(wardrobe.keys(), this.read); },
      () => { if (drop === this.dropped) { this.askedHeads = "failed"; notifyLibrary(); } /* The heads of the library stay. */ });
  }

  sync(roster: ReadonlyMap<string, HomeResident> | undefined, joints: readonly string[] | undefined,
    material: RawShaderMaterial, renderer: WebGLRenderer): void {
    this.expect(roster);
    for (const [id, home] of roster ?? []) {
      const key = "library:" + id;
      const existing = this.worn.get(key);
      const same = existing?.build.file === home.choice.person.id;
      if (existing && same && (existing.again === undefined || nowMs() < existing.again)) continue;
      existing?.dispose(!same);
      const build: Build = { file: home.choice.person.id, tall: tallResident(key, home), day: natural, night: natural, home };
      this.worn.set(key, new Resident(build, material.uniforms, renderer, false, joints, this.pause + key, same));
    }
    for (const [key, person] of this.worn) {
      if (!key.startsWith("library:") || this.wanted.has(key)) continue;
      person.dispose();
      this.worn.delete(key);
    }
  }
  get freshHead(): boolean { return !!this.heads?.warming; }
  warmStep(renderer: WebGLRenderer, camera: Camera, probe: Scene): boolean {
    for (const resident of this.worn.values()) if (resident.warmStep(renderer, camera, probe)) return true;
    return !!this.heads?.warmStep() || this.next === "wait";
  }

  releaseOne(): boolean {
    if (this.askedHeads !== "no") { this.dropHeads(); return false; }
    const first = this.worn.entries().next();
    if (first.done) return true;
    const [key, person] = first.value;
    person.dispose();
    this.worn.delete(key);
    this.shown.clear();
    return this.worn.size === 0;
  }

  readyFor(flat: OpenFlat): boolean {
    // The room can open with its original figures while detailed faces are on the way.
    if (flat.lockdown) return [...wardrobe.keys()].every(k => this.worn.get(k)?.ready());
    if (!flat.residents) return true;
    return [...this.wanted].every(k => this.worn.get(k)?.ready());
  }

  get ready(): boolean {
    return (this.askedHeads === "failed" || !!this.heads?.ready) && [...wardrobe.keys()].every(k => this.worn.get(k)?.ready());
  }

  /** Somebody failed and did not come back yet: the old bodies stay, and the page may rest. */
  get failed(): boolean { return [...this.worn.values()].some(resident => resident.quiet); }
  /** What the next painted frame does for their bodies. The heads ask for their own frames. */
  get next(): "wait" | "work" | "done" {
    const all = [...this.worn.values()].map(resident => resident.next);
    return all.includes("work") ? "work" : all.includes("wait") ? "wait" : "done";
  }
  showing(id: string): boolean { return this.shown.has(id); }

  update(items: readonly TrafficItem[], sleeping: ReadonlyMap<string, SleeperMotion>, seconds: number, flat: OpenFlat): readonly TrafficItem[] {
    const before = [...this.shown.values()].map(({ resident }) => resident), voices = items.some(({ character: c }) => !!c?.talk && wardrobe.has(c.character));
    this.shown.clear(); this.seconds = seconds; this.minute = flat.night?.minute;
    if (flat.lockdown && !this.ready) return items;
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
      const at = shift ? { ...item, at: [item.at[0]! - shift * item.turn[1]!,
        item.at[1]!, item.at[2]! + shift * item.turn[0]!] as Triple } : item;
      const dressed: ResidentDraw = sleep ? tuckedIn(draw, sleep) : { ...draw };
      if (sleep && dressed.targets && flat.lockdown) dressed.targets.floor = (floor - at.at[1]!) / item.scale;
      if (!resident.build.home) resident.listen(dressed, before.find(other => other !== resident), seconds, voices);
      if (sleep?.night && bed) {
        const pillow = linenFrame(bed).point(0, 0, .064);
        const dx = pillow[0] - at.at[0]!, dz = pillow[2] - at.at[2]!;
        const origin: Triple = [dx * item.turn[1]! - dz * item.turn[0]!, 0, dx * item.turn[0]! + dz * item.turn[1]!];
        dressed.pillow = origin.map(v => v / item.scale) as Triple;
      }
      const body = resident.show(at, dressed, !!sleep || !!flat.pyjamas?.has(draw.id), seconds, floor);
      if (!body) return true;
      this.shown.set(draw.id, { body, resident });
      return false;
    });
  }

  emit(list: Object3D[], material: RawShaderMaterial): void {
    const wearers = [...this.shown.values()].flatMap(({ resident }) => resident.wearer ?? []);
    const feet = material.uniforms["homeFeet"]?.value as Vector4[] | undefined;
    if (material.uniforms["occupied"]) material.uniforms["occupied"].value = 0;
    let count = 0;
    for (const { body, resident } of this.shown.values()) {
      resident.contacts.seat(material.uniforms);
      if (feet) for (const foot of resident.contacts.feet) feet[count++]?.copy(foot);
      shareRoomLight(body, material);
      list.push(body);
      resident.accessories(list, material);
    }
    if (feet) while (count < feet.length) feet[count++]!.set(0, 0, 0, 0);
    this.heads?.emit(list, wearers, material.uniforms, this.seconds, phoneTier(), this.minute);
  }

  private dropHeads(): void { this.heads?.dispose(); this.heads = undefined; this.askedHeads = "no"; this.dropped++; }

  dispose(): void {
    for (const person of this.worn.values()) person.dispose();
    this.dropHeads();
    this.worn.clear(); this.shown.clear(); this.wanted.clear();
  }
}

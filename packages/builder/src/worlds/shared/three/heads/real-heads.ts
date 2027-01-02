// Who at home has a real head, which level of it is drawn from where the viewer stands, and how it sits on the body.
// Nearer than about 2 m the near level, beyond that the middle one, which arrives first.
// Levels dissolve into each other. Only when a file fails does the head of the library stay.
import { Camera, Matrix4, Quaternion, Scene, Vector2, Vector3, Vector4, type IUniform, type Object3D, type WebGLRenderer } from "three";
import { loadHeadFile } from "#real-heads";
import { PATIENCE_MS } from "../flat-patience.ts";
import { headShade } from "../head-shade.ts";
import { notifyLibrary } from "../library/frame.ts";
import { Face, type Look } from "./face.ts";
import { readHead } from "./file.ts";
import { Head } from "./head.ts";
import { headLight } from "./light.ts";
import { headModel } from "./model.ts";
import { Stage } from "./stage.ts";

/** One person of this frame. `data` holds the turn and place of each bone; `ahead` and `across` are the way they face. */
export interface Wearer {
  readonly id: string; readonly character: string; readonly data: Int16Array;
  readonly at: ArrayLike<number>; readonly ahead: number; readonly across: number; readonly size: number;
  readonly blink: boolean; readonly asleep: boolean; readonly busy: boolean; readonly talk: number; readonly bite?: number | undefined;
  /** How far sleep holds the lids down, what they look at (in the world) and how much they turn to the other one, 0 to 1. */
  readonly lids?: number; readonly sees?: readonly number[] | undefined; readonly heed?: number;
  /** The rims of their glasses on the body at rest: half the distance, height, depth, radius. */
  readonly rims?: readonly number[] | undefined;
  /** How far the library's head has given way (0 to 1), and the tone of the skin that stays (one number a channel, 1 as made). */
  readonly gone: { value: number }; readonly tone: Vector3;
}
interface Cast { file: string; /** From the head's frame to the body at rest, metres. */ seat: readonly [number, number, number]; /** How much larger than its file. */ scale: number; tone: readonly [number, number, number] }
const cast = new Map<string, Cast>([
  ["almagro/mara", { file: "woman-a", seat: [0, 1.5555, .012], scale: 1, tone: [1.02, 1.24, 1.2] }],
  ["almagro/julian", { file: "man-b", seat: [0, 1.6455, .03], scale: 1.08, tone: [.87, .87, .93] }],
]);
/** Skull and jaw as balls in the head's frame, for the shadow they throw. */
const SKULL = [0, .012, .002, .094] as const, JAW = [0, -.066, .046, .052] as const;
const NEAR = 2, SLACK = 1.12, DISSOLVE = 500, KEPT = 15000;
/** Between the two eyes, in the head's frame. */
const EYES = new Vector3(0, -.0075, .067), PIVOT = [0, -.082, -.025] as const;
type Level = 0 | 1 | 2;

class Kept {
  /** Null for good once its file or a program failed or took too long. */
  head: Head | null | undefined;
  private readonly limit = setTimeout(() => { this.end(null); }, PATIENCE_MS);
  readonly stage = new Stage();
  used = performance.now();
  /** Drawn in the last frame: only then may its light follow the room slowly. */
  lit = false;
  /** Its first pictures are drawn, so showing it costs no more than any later frame. */
  private primed: boolean;
  private readonly pending: Set<Kept>;
  constructor(file: string, near: boolean, renderer: WebGLRenderer, pending: Set<Kept>, read = loadHeadFile) {
    this.pending = pending;
    this.primed = typeof renderer.compileAsync !== "function";
    void this.load(file + (near ? "-near" : "-middle"), near, renderer, read).catch(() => null).then(head => this.end(head));
  }
  private async load(name: string, near: boolean, renderer: WebGLRenderer, read: typeof loadHeadFile): Promise<Head | null> {
    const bytes = await read(name);
    if (!bytes || this.head === null) return null;
    const head = new Head(renderer, await headModel(await readHead(bytes)), near);
    const probe = new Scene();
    probe.children = [...this.stage.meshes];
    try { await Promise.all([head.build(), renderer.compileAsync?.(probe, new Camera())]); } catch { head.dispose(); return null; }
    return head;
  }
  /** The first end counts. A head that comes after it is given back. */
  private end(head: Head | null): void {
    if (this.head !== undefined) { head?.dispose(); return; }
    clearTimeout(this.limit); this.head = head;
    if (head && !this.primed) this.pending.add(this);
    notifyLibrary();
  }
  /** May be shown. */
  get fit(): boolean { return !!this.head && this.primed; }
  /** Draws its first pictures. One that cannot be drawn is given up. */
  prime(renderer: WebGLRenderer): void {
    const target = renderer.getRenderTarget(), head = this.head!;
    try { head.prepare(); head.wake(); this.primed = true; } catch { head.dispose(); this.head = null; } finally { renderer.setRenderTarget(target); }
    notifyLibrary();
  }
  dispose(): void { this.pending.delete(this); clearTimeout(this.limit); this.head?.dispose(); this.head = null; this.stage.dispose(); }
}

class RealHead {
  readonly cast: Cast;
  readonly place = new Matrix4(); readonly eyes = new Vector3(); readonly balls = [new Vector4(), new Vector4()]; readonly way = new Vector3(0, 1, 0);
  private readonly face: Face;
  private readonly levels = new Map<Level, Kept>();
  private shown: Level = 0; private next: Level = 0; private since = 0;
  private readonly turn = new Matrix4(); private readonly shift = new Vector3();

  private readonly pending: Set<Kept>;
  constructor(cast: Cast, seed: number, pending: Set<Kept>) { this.pending = pending; this.cast = cast; this.face = new Face(seed); }

  /** Where chest and head are now: the head hangs on the chest and turns against it. */
  stand(w: Wearer, pivot: readonly number[]): void {
    const read = (bone: number): [Quaternion, Vector3] => [new Quaternion().fromArray(w.data, bone * 8).normalize(), new Vector3().fromArray(w.data, bone * 8 + 4).multiplyScalar(4 / 32767)];
    const [chest, at] = read(2), [head, to] = read(54), seat = new Vector3(...this.cast.seat), one = new Vector3(1, 1, 1), k = this.cast.scale;
    const c = w.across * w.size, s = w.ahead * w.size, world = new Matrix4().set(c, 0, s, w.at[0]!, 0, w.size, 0, w.at[1]!, -s, 0, c, w.at[2]!, 0, 0, 0, 1);
    this.place.compose(at, chest, one).premultiply(world).multiply(new Matrix4().makeTranslation(seat)).scale(new Vector3(k, k, k));
    const back = chest.clone().invert(), middle = seat.clone().addScaledVector(new Vector3(pivot[0], pivot[1], pivot[2]), k);
    this.turn.makeRotationFromQuaternion(back.clone().multiply(head));
    this.shift.copy(middle).applyQuaternion(head).add(to).sub(at).applyQuaternion(back).sub(middle).divideScalar(k);
    this.eyes.set(0, 0, .07).applyMatrix4(this.place);
    const mid = new Vector3(...pivot), spot = new Vector3();
    [SKULL, JAW].forEach(([x, y, z, r], i) => {
      spot.set(x, y, z).sub(mid).applyMatrix4(this.turn).add(mid).add(this.shift).applyMatrix4(this.place);
      this.balls[i]!.set(spot.x, spot.y, spot.z, r * k * w.size);
    });
  }

  /** Asks for a level; it is held for a while after its last use. */
  hold(level: 1 | 2, renderer: WebGLRenderer, read?: typeof loadHeadFile): Kept {
    let kept = this.levels.get(level);
    if (!kept) this.levels.set(level, kept = new Kept(this.cast.file, level === 2, renderer, this.pending, read));
    kept.used = performance.now();
    return kept;
  }

  /** The head that is always on the card for them: the middle one, or the near one while the visitor stays close. */
  standing(renderer: WebGLRenderer): Kept { return this.shown === 2 && this.next === 2 && this.levels.get(2) || this.hold(1, renderer); }

  /** Picks the level for this distance and moves the dissolve on. */
  choose(w: Wearer, distance: number, phone: boolean, renderer: WebGLRenderer): void {
    const slack = (level: Level): number => this.next >= level ? SLACK : 1, now = performance.now();
    const want: Level = distance < Infinity ? distance < NEAR * slack(2) && !phone ? 2 : 1 : 0;
    const have = (level: Level): boolean => !level || this.hold(level, renderer).fit;
    // The middle level comes first: it is small and stands in until the near one is there. Then it may leave the card.
    const middle = want > 0 && (want === 1 || this.shown !== 2 || this.next !== 2) && have(1), ready: Level = want === 2 && have(2) ? 2 : middle ? 1 : want ? this.next : 0;
    if (!this.shown && !this.next && ready) this.shown = this.next = ready; // the first head they show is their own
    else if (this.shown === this.next && ready !== this.shown) { this.next = ready; this.since = now; }
    const amount = this.shown === this.next ? 1 : Math.min(1, (now - this.since) / DISSOLVE);
    if (amount >= 1) this.shown = this.next;
    const moving = this.shown !== this.next;
    for (const [level, kept] of this.levels) {
      if (level === this.next && moving) kept.stage.shown.set(0, amount); else if (level === this.shown) kept.stage.shown.set(moving ? amount : 0, 1); else kept.stage.shown.set(0, 0);
      if (level === this.shown || level === this.next) kept.used = now; else kept.stage.release();
      if (now - kept.used > KEPT) { kept.dispose(); this.levels.delete(level); }
    }
    const away = moving ? this.shown === 0 ? amount : this.next === 0 ? 1 - amount : 1 : this.shown ? 1 : 0;
    w.gone.value = away; w.tone.set(...this.cast.tone).lerp(new Vector3(1, 1, 1), 1 - away);
  }

  drawn(): Kept[] { return [...this.levels].filter(([level, kept]) => kept.head && kept.stage.shown.y > kept.stage.shown.x && (level === this.shown || level === this.next)).map(([, kept]) => kept); }

  /** Moves the face and turns the light of the room into the head's frame. */
  live(w: Wearer, seconds: number, others: readonly RealHead[], uniforms: Record<string, IUniform>, blend: boolean): void {
    const into = new Matrix4().copy(this.place).invert(), turned = new Matrix4().copy(this.turn).invert(), deg = 180 / Math.PI, neck = new Vector3(...PIVOT);
    // From the middle between the eyes to a point of the world, when the eyes reach it.
    const toward = (point: Vector3, reach: number, kind: boolean): Look | undefined => {
      const to = point.applyMatrix4(into).sub(this.shift).sub(neck).applyMatrix4(turned).add(neck).sub(EYES), flat = Math.hypot(to.x, to.z), side = Math.atan2(to.x, to.z) * deg, up = Math.atan2(to.y, flat) * deg;
      if (to.length() < reach && Math.abs(side) < 45 && up < 28 && up > -45) return { side, up, close: Math.atan2(.031, flat) * deg, kind };
    };
    let look: Look | undefined;
    const heed = w.heed ?? 0, thing = w.sees && !w.asleep ? toward(new Vector3(...w.sees), 9, false) : undefined;
    if (!w.asleep && (heed > .35 || !thing || this.face.glances(seconds))) for (const other of others) if (other !== this) look ??= toward(other.eyes.clone(), 4.5, true);
    this.face.update({ seconds, blink: w.blink, asleep: w.asleep, talk: w.talk, bite: w.bite, busy: w.busy && heed < .35, look: look ?? thing, lids: w.lids });
    const own = new Matrix4().extractRotation(this.place).invert(), light = headLight(uniforms, this.eyes.toArray(), (d) => new Vector3(...d).applyMatrix4(own).toArray(), w.size);
    if (w.asleep) light.ground = [light.ground[0] * .6, light.ground[1] * .6, light.ground[2] * .6]; // the pillow takes much of the light from below
    this.way.fromArray(light.way);
    const [, up, front] = this.cast.seat, k = this.cast.scale, rims = w.rims && new Vector4(w.rims[0]! / k, (w.rims[1]! - up) / k, (w.rims[2]! - front) / k, w.rims[3]! / k);
    const drawn = this.drawn();
    for (const kept of this.levels.values()) {
      if (!drawn.includes(kept)) { kept.lit = false; continue; }
      // Refresh all cached passes together when the light changes abruptly.
      const ease = kept.lit && blend;
      if (!ease) kept.head!.wake();
      kept.head!.setPose({ weights: this.face.weights, gaze: this.face.gaze, turn: this.turn, shift: this.shift, rims });
      kept.head!.setLight(light, ease ? .2 : 1);
      kept.lit = true;
    }
  }
  /** Nobody sees this head now. */
  rest(): void { for (const kept of this.levels.values()) kept.lit = false; }
  dispose(): void { for (const kept of this.levels.values()) kept.dispose(); this.levels.clear(); }
}

export class RealHeads {
  private readonly heads = new Map<string, RealHead>();
  private lamps: number | undefined;
  private minute: number | undefined;
  private readonly pending = new Set<Kept>();
  private readonly renderer: WebGLRenderer;
  private readonly size = new Vector2();
  constructor(renderer: WebGLRenderer) { this.renderer = renderer; }

  private of(character: string): RealHead | undefined {
    const part = cast.get(character), head = this.heads.get(character);
    if (!part || head) return head;
    const made = new RealHead(part, this.heads.size + 1, this.pending);
    this.heads.set(character, made);
    return made;
  }

  /** Asks for the middle heads of these people before anybody sees them. */
  load(characters: Iterable<string>, read?: typeof loadHeadFile): void { for (const character of characters) this.of(character)?.hold(1, this.renderer, read); }

  /** Whether this person will never have a real head. */
  failed(character: string): boolean { return !cast.has(character) || this.heads.get(character)?.standing(this.renderer).head === null; }

  /** Whether each of them has a head to show, or never will. */
  get ready(): boolean {
    return [...this.heads.values()].every((of) => { const { head, fit } = of.standing(this.renderer); return head === null || fit; });
  }

  get warming(): boolean { return this.pending.size > 0; }

  /** Draws the first pictures of one new head outside the view; false when there is none. Call it once a frame. */
  warmStep(): boolean {
    const kept = this.pending.values().next().value;
    if (!kept) return false;
    this.pending.delete(kept);
    kept.prime(this.renderer);
    return true;
  }

  /** Adds the heads of everybody near to the objects of the frame. `eye`: the viewer, or undefined in a map view. */
  emit(list: Object3D[], people: readonly Wearer[], uniforms: Record<string, IUniform>, seconds: number, phone: boolean, minute?: number): void {
    // The room changes in one draw on a switch or a seek. A paused
    // picture may have no further frames in which to fade the old light.
    const lamps = uniforms["homeLamps"]?.value as number | undefined;
    const advance = minute !== undefined && this.minute !== undefined ? minute - this.minute : 0;
    const blend = lamps === this.lamps && advance >= 0 && advance <= 1;
    this.minute = minute;
    this.lamps = lamps;
    const at = uniforms["skyEye"]?.value as ArrayLike<number> | undefined, eye = at && at[3]! > .5 ? new Vector3(at[0], at[1], at[2]) : undefined, here: [RealHead, Wearer][] = [];
    // The overhead camera has parallel rays. Its direction is the same at each face.
    const front = uniforms["skyFront"]?.value as ArrayLike<number> | undefined;
    const axis = !eye && front ? new Vector3().fromArray(front).normalize() : undefined;
    for (const w of people) {
      const head = this.of(w.character);
      if (!head || this.failed(w.character)) continue;
      head.stand(w, PIVOT);
      head.choose(w, eye ? head.eyes.distanceTo(eye) / w.size : axis ? NEAR * 2 : Infinity, phone, this.renderer);
      here.push([head, w]);
    }
    const drawn: { head: RealHead; kept: Kept }[] = [], balls = headShade.headBalls.value;
    for (const ball of balls) ball.w = 0;
    for (const [head, w] of here) {
      const levels = head.drawn();
      if (!levels.length) { head.rest(); continue; }
      head.live(w, seconds, here.map(([h]) => h), uniforms, blend);
      const free = balls.findIndex((b) => !b.w);
      if (free >= 0) { head.balls.forEach((b, i) => { balls[free + i]!.copy(b).w *= w.gone.value; }); headShade.headLamp.value.copy(head.way); }
      for (const kept of levels) { drawn.push({ head, kept }); list.push(...kept.stage.meshes); }
    }
    const first = drawn[0]?.kept.stage.meshes[0];
    if (!first || (!eye && !axis)) return;
    // Only when the room is drawn is its camera known: the first head to be laid in draws the pictures of all.
    first.onBeforeRender = (renderer, _scene, camera) => {
      const target = renderer.getRenderTarget(), auto = renderer.autoClear;
      renderer.autoClear = false;
      if (target) this.size.set(target.width, target.height); else renderer.getDrawingBufferSize(this.size);
      for (const { head, kept } of drawn) {
        kept.head!.prepare();
        kept.stage.paint(renderer, camera, kept.head!, head.place, eye ?? head.eyes.clone().addScaledVector(axis!, 100), this.size.x, this.size.y);
      }
      renderer.setRenderTarget(target); renderer.autoClear = auto;
    };
    for (const { kept } of drawn) for (const mesh of kept.stage.meshes) if (mesh !== first) mesh.onBeforeRender = () => {};
  }
  dispose(): void { for (const ball of headShade.headBalls.value) ball.w = 0; for (const head of this.heads.values()) head.dispose(); this.heads.clear(); }
}

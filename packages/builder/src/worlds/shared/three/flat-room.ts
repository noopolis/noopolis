import { bookSupport } from "./flat-props.ts";
import { Scene, type Camera, type Mesh, type Object3D, type RawShaderMaterial, type WebGLRenderer } from "three";
import { linenAt, linenFrame, type LinenState, type OpenFlat } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import type { TrafficItem } from "./scene-input.ts";
import { household } from "./flat-household.ts";
import { FlatLight } from "./flat-light.ts";
import { local, roomPlan, type Plan } from "./flat-plan.ts";
import { finishRoom } from "./flat-surfaces.ts";
import { FlatWalls } from "./flat-walls.ts";
import { Fittings } from "./flat-fittings.ts";
import { keepsakes } from "./flat-keepsakes.ts";
import { FlatTasks } from "./flat-tasks.ts";
import { settleSleepers, type SleeperMotion } from "./sleep-poses.ts";
import { PATIENCE_MS } from "./flat-patience.ts";
import { FlatPeople } from "./flat-people.ts";
import { clearRetryPause, nextRetryAt, nowMs } from "../../core/index.ts";
import { notifyLibrary } from "./library/frame.ts";
import { flatMaterial } from "./flat-finish.ts";
import { basketPatches, coverPatches, drape, laundry } from "./linen-cover.ts";
import { Fabric, type Vertex } from "./linen-geometry.ts";
import { mattress, mattressPatches, pillowCount, pillowPatches, pillows, weights } from "./linen-pad.ts";
import type { HomeResident } from "./library/split.ts";

class Bed {
  readonly pad: Fabric;
  readonly sheet: Fabric;
  readonly basket: Fabric;
  private rest = "";
  readonly support = new Map<string, number>();
  private readonly width: number;

  private readonly rise: number;
  private readonly metre: number;
  private readonly fitted: boolean;

  constructor(state: LinenState, material: RawShaderMaterial, flat: OpenFlat) {
    const { keeper, berths } = state.plan;
    const { width, unit } = linenFrame(keeper);
    this.width = width;
    this.metre = roomMetre(flat);
    this.fitted = !!flat.lockdown;
    this.rise = flat.lockdown ? (mattressTop * roomMetre(flat) - keeper.cover.height) / unit : 0;
    this.pad = new Fabric([...mattressPatches, ...pillowPatches(pillowCount(berths))], keeper, material);
    this.sheet = new Fabric(coverPatches, keeper, material);
    this.basket = new Fabric(basketPatches, keeper, material);
  }
  // Thicken the mattress above the existing slats. The bottom seam stays on the frame.
  private raised(write: Vertex): Vertex {
    if (!this.rise) return write;
    return (x, y, z, rgb, shade, breathing) =>
      write(x, y + this.rise * Math.min(1, Math.max(0, (y + .154) / .12)), z, rgb, shade, breathing);
  }

  emit(list: Object3D[], state: LinenState, people: ReadonlyMap<string, SleeperMotion>, seconds: number): void {
    const loads = weights(state, people, this.metre), width = this.width;
    const rest = [state.straight, state.gather, ...loads.flatMap(p => [p.head, p.hips, p.roll, p.fold, p.clear, p.x, p.body?.z, p.body?.face, p.body?.supports?.length, p.body?.chest, p.body?.left.x, p.body?.right.x, p.body?.size, p.body?.amount, p.body?.limb(1).reach])].join(",");
    const changed = rest !== this.rest;
    if (changed) {
      this.rest = rest;
      this.support.clear();
      this.pad.update(write => {
        const point = this.raised(write); mattress(point, width, loads, state.gather); pillows(point, loads, width, state.straight); });
      if (state.plan.habit === "wash") this.basket.update(point => laundry(point, width, state));
    }
    const still = loads.every(p => p.fold === 1);
    const covered = state.stage !== "bare" && (state.stage !== "stripping" || state.gather < .96);
    if (covered && changed) this.sheet.update(point => drape(this.raised(point), width, state, loads, 0, this.fitted));
    if (covered && !still) this.sheet.breathe(seconds);
    list.push(this.pad.mesh);
    if (covered) list.push(this.sheet.mesh);
    if (state.plan.habit === "wash") list.push(this.basket.mesh);
  }
  dispose(): void { this.sheet.dispose(); this.pad.dispose(); this.basket.dispose(); }
}

import { primeRoom, RoomFade } from "./flat-fade.ts";
import { prepareDining } from "./flat-dining.ts";
import { DiningSet, dining, mattressTop, roomMetre } from "./flat-furniture.ts";

interface WarmJob { mesh: Mesh; state: "queued" | "compiling" | "compiled"; since: number }
let rooms = 0;

export class FlatRoom {
  readonly fade = new RoomFade();
  readonly dining = new DiningSet();
  readonly replaced = new Set<string>();

  surface!: RawShaderMaterial;
  private cotton?: RawShaderMaterial;
  private trim!: RawShaderMaterial;
  private readonly fittings = new Fittings();
  readonly tasks = new FlatTasks();
  readonly people: FlatPeople;
  private ornaments: ReturnType<typeof keepsakes> = [];
  private readonly beds = new Map<string, Bed>();
  private readonly asleep = new Map<string, SleeperMotion>();
  private readonly warmQueue: WarmJob[] = [];
  /** After a program or a first drawing that threw: from when on the room tries again. */
  private readonly pause = `room:${++rooms}`;
  private again = 0;
  private readonly probe = new Scene();
  private interior: { plan: Plan; light: FlatLight; walls?: FlatWalls } | undefined;
  private home: ReturnType<typeof household> | undefined;
  hidden: ReadonlySet<string> | null | undefined;
  private stage = 0;
  private dropStage = 0;
  private live = false;
  private flat!: OpenFlat;
  private roster?: ReadonlyMap<string, HomeResident> | undefined;
  private joints?: readonly string[] | undefined;
  private seconds = 0;

  constructor(read?: typeof import("#real-heads").loadHeadFile) { this.people = new FlatPeople(read); }

  prepare(flat: OpenFlat, roster?: ReadonlyMap<string, HomeResident>, joints?: readonly string[]): void {
    if (this.flat && this.flat.fixtures !== flat.fixtures) this.releaseFixtures();
    this.dining.begin();
    if (flat.lockdown && !this.flat?.lockdown && typeof window !== "undefined") void prepareDining().catch(() => {});
    this.flat = flat;
    this.roster = roster;
    this.joints = joints;
    if (flat.residents) this.people.expect(roster);
    this.replaced.clear();
    for (const { plan } of flat.beds) {
      this.replaced.add("bedding/" + plan.keeper.cover.id + "/pad");
      this.replaced.add("bedding/" + plan.keeper.cover.id + "/sheet");
    }
    if (!flat.lockdown) return;
    for (const name of dining) if (name !== "galley/room" || this.home) this.replaced.add(name);
    // The close table has its own dishes.
    if (flat.fixtures.some(f => f.name === "dining-table")) this.replaced.add("galley/setting");
    if (this.home) this.replaced.add("galley/fitted");
    for (const f of flat.fixtures) {
      if (this.home?.door && f.name === "fridge" && f.id) {
        this.replaced.add(f.id + "/on");
        this.replaced.add(f.id + "/off");
      }
      if (!f.id || (f.name !== "cooker-60" && f.name !== "basin" && f.name !== "sink-60")) continue;
      this.replaced.add(f.id + "/trim");
      this.replaced.add(f.id + "/on");
    }
  }

  get ready(): boolean {
    const peopled = !!(this.flat.lockdown || this.flat.residents);
    if (!this.live) return !peopled || this.people.readyFor(this.flat);
    return this.stage >= 4 && !this.warmQueue.length && (!peopled || this.people.readyFor(this.flat));
  }

  /** Its own programs wait: for the end of a pause, or for one that hangs. That one is not asked for again, it would be
   *  the same program; if it comes after all, the page hears of it. */
  private get stuck(): boolean {
    const head = this.warmQueue[0], now = nowMs();
    return !!head && (head.state === "compiling" ? now - head.since >= PATIENCE_MS : now < this.again);
  }
  /** A failed exit program can rest while the close room stays visible. */
  get resting(): boolean { return this.people.failed || this.stuck || this.fade.stuck; }
  /** Whether the next painted frame gets something on, in the order of `buildStep` and `prime`. */
  private get busy(): boolean {
    const head = this.warmQueue[0], { next } = this.people;
    if (this.stage < 4) return true;
    if (head && !this.stuck) return head.state !== "compiling";
    return next === "work" || (next === "done" && this.fade.busy);
  }

  mask(id: string, holder: Object3D): void {
    if (this.fade.active && this.people.showing(id)) this.fade.mask(holder);
    else if (this.flat?.lockdown) this.fade.watch(holder);
  }

  update(flat: OpenFlat, traffic: readonly BodyTraffic[], posed: readonly TrafficItem[], seconds: number,
    roster?: ReadonlyMap<string, HomeResident>): readonly TrafficItem[] {
    if (this.flat !== flat) this.prepare(flat, roster, this.joints);
    this.seconds = seconds;
    this.dining.move(traffic);
    this.asleep.clear();
    for (const { body } of traffic) if (body?.id && body.bed) this.asleep.set(body.id, body.bed);
    if (flat.night && this.asleep.size) settleSleepers(flat, this.asleep, roomMetre(flat), roster ?? this.roster);
    return this.people.update(this.tasks.update(flat, traffic, posed, seconds, roster ?? this.roster, this.asleep), this.asleep, seconds, flat);
  }

  private queueWarm(mesh: Mesh | undefined): void {
    if (mesh) this.warmQueue.push({ mesh, state: "queued", since: 0 });
  }

  private buildStep(base: RawShaderMaterial, renderer?: WebGLRenderer): void {
    const keeper = this.flat.beds[0]!.plan.keeper;
    if (this.stage === 0) {
      this.surface = flatMaterial(base, keeper, false);
      this.trim = flatMaterial(base, keeper, false, true);
      this.cotton = flatMaterial(base, keeper, true);
      for (const m of [this.surface, this.trim, this.cotton]) m.uniforms["lodFade"] = this.fade.near;
      const plan = this.flat.lockdown && roomPlan(this.flat);
      if (plan) {
        const light = new FlatLight(plan);
        this.interior = { plan, light };
        finishRoom(this.surface, plan, light, true);
        finishRoom(this.trim, plan, light, true);
        finishRoom(this.cotton, plan, light, false);
      }
      if (renderer && this.flat.lockdown) this.people.load(this.surface, renderer);
      if (renderer && this.flat.residents) this.people.sync(this.roster, this.joints, this.surface, renderer);
      this.stage = 1;
      if (this.live) return;
    }
    if (this.stage === 1) {
      if (this.flat.lockdown) {
        if (this.interior) this.interior.walls = new FlatWalls(this.interior.plan, this.trim);
        this.ornaments = keepsakes(this.flat, this.surface);
        this.queueWarm(this.ornaments[0]);
      }
      this.stage = 2;
      if (this.live) return;
    }
    if (this.stage === 2) {
      if (this.interior) this.home = household(this.flat, this.interior.plan, this.trim);
      for (const state of this.flat.beds) {
        const id = state.plan.keeper.cover.id;
        if (!this.beds.has(id)) {
          const bed = new Bed(state, this.cotton!, this.flat);
          this.beds.set(id, bed);
          if (this.live) {
            const warmList: Object3D[] = [];
            bed.emit(warmList, state, this.asleep, this.seconds);
            this.queueWarm(bed.pad.mesh);
          }
        }
      }
      this.stage = 3;
      if (this.live) return;
    }
    if (this.stage === 3) {
      if (this.live && this.flat.lockdown) {
        for (const mesh of this.fittings.warm(this.flat.fixtures, this.trim)) this.queueWarm(mesh);
        this.queueWarm(this.tasks.warm(this.flat.fixtures, this.trim));
      }
      this.stage = 4;
    }
  }

  emit(list: Object3D[], base: RawShaderMaterial, renderer?: WebGLRenderer): void {
    if (!this.flat.beds.length) return;
    this.live = typeof renderer?.compileAsync === "function";
    if (this.stage < 4) this.buildStep(base, renderer);
    if (renderer && this.flat.lockdown && this.surface) this.people.load(this.surface, renderer);
    if (renderer && this.flat.residents && this.surface) this.people.sync(this.roster, this.joints, this.surface, renderer);
    // The page rests while something is missing. What the room can still get ready by itself asks for its own frames.
    if (this.live && this.resting && this.busy) notifyLibrary();
    if (renderer && !this.fade.near.value) return;
    if (this.interior) {
      const { plan, walls, light } = this.interior, eye = this.flat.eye;
      const at = eye && local(plan, eye);
      const settled = this.asleep.size > 1 && this.flat.beds.every(b =>
        b.plan.berths.every(person => (this.asleep.get(person.id)?.exit ?? 1) < .02));
      light.update(at ?? [0, 0], base.uniforms["sunDir"]?.value, settled);
      if (walls) {
        const daylight = (1 - base.uniforms["nightGlow"]!.value) * this.fade.near.value;
        walls.reveal(at, ((eye?.[1] ?? 0) - plan.floor) / plan.unit, [], daylight);
        list.push(walls.mesh);
        if (walls.windows.visible) list.push(walls.windows);
      }
      if (this.home) {
        list.push(this.home.mesh);
        if (this.home.door) {
          this.home.door.place(this.hidden);
          list.push(this.home.door.mesh);
        }
      }
    }
    const first = list.length;
    this.people.emit(list, this.surface);
    this.dining.emit(list, this.surface);
    this.tasks.tableObjects(list, this.surface);
    list.push(...this.ornaments);
    for (const mesh of this.ornaments) mesh.makeRoom?.(list, first, this.tasks.servings);
    if (this.flat.lockdown) for (const f of this.flat.fixtures) {
      if (f.id && (f.name === "cooker-60" || f.name === "basin" || f.name === "sink-60")) this.fittings.emit(list, f, this.tasks.using(f), this.seconds, this.trim);
    }
    this.tasks.emit(list, this.trim, this.home && this.flat.fixtures.find(f => f.name === "basin"));
    for (const state of this.flat.beds) {
      const id = state.plan.keeper.cover.id;
      let bed = this.beds.get(id);
      if (!bed) this.beds.set(id, bed = new Bed(state, this.cotton!, this.flat));
      const { plan, stage } = state;
      const waiting = (stage === "making" || stage === "fresh" || stage === "stripping") && !this.tasks.tending.has(plan.keeper.id);
      const still = waiting ? linenAt(plan, (stage === "fresh" ? plan.replace : plan.start) - .1) : state;
      bed.emit(list, still, this.asleep, this.seconds);
      for (const berth of plan.berths) {
        const book = this.tasks.parkedBooks.get(berth.id);
        if (!book) continue;
        const height = bed.support.get(berth.id) ?? bookSupport(book, bed.pad.mesh, list.includes(bed.sheet.mesh) ? bed.sheet.mesh : undefined);
        bed.support.set(berth.id, height);
        book.matrixWorld.elements[13] = height;
      }
    }
  }

  /** Compile and prime at most one flat shader/PSO per frame inside the active render target. */
  prime(renderer: WebGLRenderer, camera: Camera): void {
    if (!this.live) return;
    const head = this.warmQueue[0];
    // One that is stuck holds nobody else back: the people and the fade get ready meanwhile.
    if (head && !this.stuck) {
      if (head.state === "compiling") return;
      this.probe.children = [head.mesh];
      try {
        if (head.state === "queued") {
          const done = (): void => {
            const quiet = this.warmQueue[0] === head && this.resting;
            head.state = "compiled";
            if (quiet) notifyLibrary();
          };
          void renderer.compileAsync(this.probe, camera).then(done, done);
          head.state = "compiling"; head.since = nowMs();
        } else {
          primeRoom(renderer, camera, this.probe, head.mesh);
          this.warmQueue.shift(); clearRetryPause(this.pause);
        }
      } catch {
        head.state = "queued"; this.again = nextRetryAt(this.pause);
      } finally { this.probe.children = []; }
      return;
    }
    if (this.flat?.lockdown || this.flat?.residents) {
      // A closer face may arrive after the couple is visible. The bodies are already primed.
      const steady = this.flat.lockdown && this.fade.near.value === 1;
      if ((!steady || this.people.freshHead) && this.people.warmStep(renderer, camera, this.probe)) return;
      if (this.flat.lockdown && this.fade.warming) this.fade.warmStep(renderer, camera);
    }
  }

  /** Release held GPU pieces one small group per frame once the camera stays away. */
  releaseStep(): boolean {
    if (this.dropStage === 0) {
      if (this.people.releaseOne()) this.dropStage = 1;
      return false;
    }
    if (this.dropStage === 1) {
      for (const bed of this.beds.values()) bed.dispose();
      this.beds.clear();
      this.dropStage = 2;
      return false;
    }
    if (this.dropStage === 2) {
      this.fittings.dispose();
      this.tasks.dispose();
      this.dropStage = 3;
      return false;
    }
    if (this.dropStage === 3) {
      this.releaseRoom();
      for (const mesh of this.ornaments) mesh.geometry.dispose();
      this.ornaments = [];
      this.trim?.dispose(); this.surface?.dispose(); this.cotton?.dispose(); delete this.cotton;
      this.dropQueue();
      this.stage = 0;
      this.dropStage = 4;
      return false;
    }
    this.fade.dispose();
    this.dropStage = 0;
    return true;
  }

  private dropQueue(): void { this.warmQueue.length = this.again = 0; clearRetryPause(this.pause); }

  private releaseRoom(): void {
    this.dining.dispose();
    this.interior?.walls?.dispose();
    this.interior?.light.dispose();
    this.interior = undefined;
    this.home?.mesh.geometry.dispose();
    this.home?.door?.mesh.geometry.dispose();
    this.home = undefined;
    this.hidden = undefined;
  }

  private releaseFixtures(): void {
    this.releaseRoom();
    for (const bed of this.beds.values()) bed.dispose();
    for (const mesh of this.ornaments) mesh.geometry.dispose();
    this.ornaments = [];
    this.beds.clear(); this.tasks.dispose();
    this.fittings.dispose(); this.trim?.dispose();
    this.surface?.dispose(); this.cotton?.dispose(); delete this.cotton;
    this.dropQueue();
    this.stage = 0;
  }

  dispose(): void {
    this.fade.dispose();
    this.people.dispose();
    this.releaseFixtures();
    this.dropStage = 0;
  }
}

import type { Object3D, RawShaderMaterial, WebGLRenderer } from "three";
import { linenFrame, type BedMotion, type LinenState, type OpenFlat } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import type { TrafficItem } from "./scene-input.ts";
import { Fittings } from "./flat-fittings.ts";
import { keepsakes } from "./flat-keepsakes.ts";
import { FlatTasks } from "./flat-tasks.ts";
import { FlatPeople } from "./flat-people.ts";
import { flatMaterial } from "./flat-finish.ts";
import { basketPatches, coverPatches, drape, laundry } from "./linen-cover.ts";
import { Fabric } from "./linen-geometry.ts";
import { mattress, mattressPatches, pillowPatches, pillows, weights } from "./linen-pad.ts";

class Bed {
  readonly pad: Fabric;
  readonly sheet: Fabric;
  readonly basket: Fabric;
  private rest = "";
  private readonly width: number;

  constructor(state: LinenState, material: RawShaderMaterial) {
    const { keeper, berths } = state.plan;
    this.width = linenFrame(keeper).width;
    this.pad = new Fabric([...mattressPatches, ...pillowPatches(berths.length)], keeper, material);
    this.sheet = new Fabric(coverPatches, keeper, material);
    this.basket = new Fabric(basketPatches, keeper, material);
  }
  emit(list: Object3D[], state: LinenState, people: ReadonlyMap<string, BedMotion>, seconds: number): void {
    const loads = weights(state, people), width = this.width;
    const rest = [state.straight, state.gather, ...loads.flatMap(p => [p.head, p.hips, p.roll, p.fold, p.clear])].join(",");
    const changed = rest !== this.rest;
    if (changed) {
      this.rest = rest;
      this.pad.update(point => { mattress(point, width, loads, state.gather); pillows(point, loads, width, state.straight); });
      if (state.plan.habit === "wash") this.basket.update(point => laundry(point, width, state));
    }
    const still = loads.every(p => p.fold === 1);
    const covered = state.stage !== "bare" && (state.stage !== "stripping" || state.gather < .96);
    if (covered && changed) this.sheet.update(point => drape(point, width, state, loads, 0));
    if (covered && !still) this.sheet.breathe(seconds);
    list.push(this.pad.mesh);
    if (covered) list.push(this.sheet.mesh);
    if (state.plan.habit === "wash") list.push(this.basket.mesh);
  }
  dispose(): void { this.sheet.dispose(); this.pad.dispose(); this.basket.dispose(); }
}

export { RoomFade } from "./flat-fade.ts";

export class FlatRoom {
  surface!: RawShaderMaterial;
  private cotton?: RawShaderMaterial;
  private trim!: RawShaderMaterial;
  private readonly fittings = new Fittings();
  readonly tasks = new FlatTasks();
  readonly people = new FlatPeople();
  private ornaments: ReturnType<typeof keepsakes> = [];
  private readonly beds = new Map<string, Bed>();
  private readonly asleep = new Map<string, BedMotion>();
  private flat!: OpenFlat;
  private seconds = 0;

  update(flat: OpenFlat, traffic: readonly BodyTraffic[], posed: readonly TrafficItem[], seconds: number): readonly TrafficItem[] {
    if (this.flat && this.flat.beds[0]?.plan.keeper !== flat.beds[0]?.plan.keeper) this.dispose();
    this.flat = flat;
    this.seconds = seconds;
    this.asleep.clear();
    for (const { body } of traffic) if (body?.id && body.bed) this.asleep.set(body.id, body.bed);
    return this.people.update(this.tasks.update(flat, traffic, posed, seconds), this.asleep, seconds, flat);
  }
  emit(list: Object3D[], base: RawShaderMaterial, renderer?: WebGLRenderer): void {
    const keeper = this.flat.beds[0]!.plan.keeper;
    if (!this.cotton) {
      this.surface = flatMaterial(base, keeper, false);
      this.trim = flatMaterial(base, keeper, false, true);
      this.cotton = flatMaterial(base, keeper, true);
      if (this.flat.lockdown) this.ornaments = keepsakes(this.flat, this.surface);
    }
    if (renderer) this.people.emit(list, this.surface, renderer);
    list.push(...this.ornaments);
    if (this.flat.lockdown) for (const f of this.flat.fixtures) {
      if (f.id && (f.name === "cooker-60" || f.name === "basin" || f.name === "sink-60")) this.fittings.emit(list, f, this.tasks.using(f), this.seconds, this.trim);
    }
    this.tasks.emit(list, this.trim);
    for (const state of this.flat.beds) {
      const id = state.plan.keeper.cover.id;
      let bed = this.beds.get(id);
      if (!bed) this.beds.set(id, bed = new Bed(state, this.cotton));
      bed.emit(list, state, this.asleep, this.seconds);
    }
  }
  dispose(): void {
    for (const bed of this.beds.values()) bed.dispose();
    for (const mesh of this.ornaments) mesh.geometry.dispose();
    this.ornaments = [];
    this.beds.clear(); this.people.dispose(); this.tasks.dispose();
    this.fittings.dispose(); this.trim?.dispose();
    this.surface?.dispose(); this.cotton?.dispose(); delete this.cotton;
  }
}

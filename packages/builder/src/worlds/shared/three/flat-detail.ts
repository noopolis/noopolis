import { renderLook } from "../../core/index.ts";
import type { OpenFlat } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { leftCover } from "./bed-cover.ts";
import { looseThings } from "./loose-things.ts";
import { usedDishes } from "./used-dishes.ts";
import { FlatArrival } from "./flat-arrival.ts";
import { phoneTier } from "./quality.ts";
import type { FlatRoom } from "./flat-room.ts";
import type { HomeResident } from "./library/split.ts";
import type { TrafficItem } from "./scene-input.ts";

/** Distance to the open room in metres. Only this gate asks for its close surfaces and fittings. */
export const flatDetail = (distanceMetres: number, open = false): boolean =>
  renderLook() === "detailed" && distanceMetres < (open ? 10.5 : 9);

/** Approach band where the room loads and compiles ahead of the crossing, without showing yet. */
export const flatPreload = (distanceMetres: number): boolean =>
  renderLook() === "detailed" && distanceMetres < 15;

const KEEP_MS = 18_000;
const memoryTight = (): boolean => {
  const mem = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  return !!mem && mem.jsHeapSizeLimit > 0 && mem.usedJSHeapSize / mem.jsHeapSizeLimit > .8;
};

interface Parts { traffic?: TrafficItem[]; pending: boolean }

/** Held by one painter. Loading a module never holds a floor, a person or a graphics resource. */
export class FlatLayer {
  private Room?: typeof FlatRoom;
  private room: FlatRoom | undefined;
  private arrival?: FlatArrival;
  private waiting = false;
  private failed = false;
  private hidden = new Set<string>();
  private home?: string;
  private awaySince?: number;
  private releasing = false;
  private active = false;
  outgoing: TrafficItem[] = [];
  pending = false;
  enteringHome = false;

  prepare(flat: OpenFlat | undefined, traffic: readonly BodyTraffic[] | undefined, bodies: Parts, seconds: number,
    roster?: ReadonlyMap<string, HomeResident>, joints?: readonly string[]): FlatRoom | undefined {
    this.hidden.clear();
    this.outgoing = [];
    this.pending = false;
    this.active = this.enteringHome = false;
    if (!flat || !flat.near && renderLook() !== "detailed") { this.dispose(); return; }
    const want = flat.near || !!flat.preload;
    const key = flat.beds[0]?.plan.berths[0]?.id;
    const cancelled = this.arrival && (!want || !flat.lockdown) && !this.room?.people.ready;
    if (cancelled || (want && this.releasing) || (this.home && key && this.home !== key)) this.dispose();
    if (want && !this.Room && !this.failed) {
      if (!this.waiting) {
        this.waiting = true;
        void import("./flat-room.ts").then(({ FlatRoom }) => { this.Room = FlatRoom; }, () => { this.failed = true; this.dispose(); });
      }
      this.pending = true;
    }
    this.enteringHome = !!(flat.near && flat.lockdown && !this.failed && !this.room?.resting && phoneTier());
    if (flat.pending) { this.pending = bodies.pending = true; return; }
    // Let the floor plan finish its small imports before the four larger transfers use the connections.
    if (want && flat.lockdown && !this.failed && typeof window !== "undefined") this.arrival ??= new FlatArrival(phoneTier());
    if (key) this.home = key;
    if (want) {
      delete this.awaySince;
      if (this.Room) this.room ??= new this.Room(this.arrival?.read);
    }
    const room = this.room;
    const now = performance.now();
    const live = !!room && (want || room.fade.near.value > 0 || room.fade.active);
    let share = 0;
    if (live) {
      room.prepare(flat, roster, joints);
      const ready = room.ready;
      if (!ready && !room.resting) this.pending = true;
      // While faces load the original room stays interactive. Change the bedding and its sleepers together.
      const close = flat.near && ready && (!flat.lockdown || room.people.ready);
      // Entry swaps both residents at once. An early exit must not draw an unprimed fade.
      const immediate = flat.lockdown && (close || room.fade.warming);
      share = room.fade.request(close, now, immediate);
      if (room.fade.active || (close && room.fade.busy)) this.pending = true;
      if (this.pending) bodies.pending = true;
      this.active = flat.near || share > 0;
    } else if (room) {
      this.awaySince ??= now;
      if (memoryTight()) this.dispose();
      else if (this.releasing || now - this.awaySince >= KEEP_MS) {
        this.releasing = true;
        if (room.releaseStep()) { this.room = undefined; this.dispose(); }
        else this.pending = bodies.pending = true;
      }
    }

    const covers = new Set<string>();
    for (const state of flat.beds) {
      const bed = state.plan.keeper, id = bed.cover.id;
      covers.add("duvet/" + id);
      if (state.stage !== "sleep" && state.stage !== "made" && !(bodies.traffic as BodyTraffic[])?.some(item => item.id === "duvet/" + id)) {
        this.hidden.add("bedding/" + id + "/sheet");
        if (share < 1 && state.gather < .6) bodies.traffic = [...bodies.traffic ?? [], leftCover(bed, state.straight)];
      }
    }
    if (flat.dishes) bodies.traffic = [...bodies.traffic ?? [], ...usedDishes(flat.dishes)];
    if (flat.things) bodies.traffic = [...bodies.traffic ?? [], ...looseThings(flat.things)];
    if (room && live && (share || (flat.near && !flat.beds.length))) {
      const original = bodies.traffic as BodyTraffic[] | undefined;
      const kept = original?.filter(item => !item.id || !covers.has(item.id));
      bodies.traffic = [...room.update(flat, traffic ?? [], kept ?? [], seconds, roster)];
      if (share < 1) this.outgoing = original?.filter(item => item.id && (covers.has(item.id) || room.people.showing(item.id))) ?? [];
    }
    return live ? this.room : undefined;
  }

  visible(hidden: ReadonlySet<string> | null | undefined, indoor?: boolean, far = false): ReadonlySet<string> | null | undefined {
    if (!indoor) return hidden;
    if (this.room) this.room.hidden = hidden;
    const changed = !far && this.room && (this.room.fade.near.value || (this.active && !this.home)) ? this.room.replaced : undefined;
    return changed || this.hidden.size ? new Set([...hidden ?? [], ...this.hidden, ...changed ?? []]) : hidden;
  }

  dispose(): void {
    this.arrival?.dispose();
    delete this.arrival;
    this.room?.dispose();
    this.room = undefined;
    delete this.home;
    delete this.awaySince;
    this.releasing = false;
    this.active = this.enteringHome = false;
  }
}

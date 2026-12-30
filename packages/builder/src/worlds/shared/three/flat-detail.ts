import { renderLook } from "../../core/index.ts";
import type { OpenFlat } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { leftCover } from "./bed-cover.ts";
import type { FlatRoom } from "./flat-room.ts";
import type { TrafficItem } from "./scene-input.ts";

/** Distance to the open room in metres. Only this gate asks for its close surfaces and fittings. */
export const flatDetail = (distanceMetres: number, open = false): boolean =>
  renderLook() === "detailed" && distanceMetres < (open ? 10.5 : 9);

interface Parts { traffic?: TrafficItem[]; pending: boolean }

/** Held by one painter. Loading a module never holds a floor, a person or a graphics resource. */
export class FlatLayer {
  private Room?: typeof FlatRoom;
  private room: FlatRoom | undefined;
  private waiting = false;
  private failed = false;
  private hidden = new Set<string>();
  private home?: string;
  outgoing: TrafficItem[] = [];
  pending = false;

  prepare(flat: OpenFlat | undefined, traffic: readonly BodyTraffic[] | undefined, bodies: Parts, seconds: number): FlatRoom | undefined {
    this.hidden.clear();
    this.outgoing = [];
    this.pending = false;
    if (!flat || !flat.near && renderLook() !== "detailed") { this.dispose(); return; }
    if (flat.near && !this.Room && !this.failed) {
      if (!this.waiting) {
        this.waiting = true;
        void import("./flat-room.ts").then(({ FlatRoom }) => { this.Room = FlatRoom; }, () => { this.failed = true; });
      }
      this.pending = true;
    }
    if (flat.pending) { this.pending = bodies.pending = true; return; }
    const key = flat.beds[0]?.plan.berths[0]?.id;
    if (this.home !== key) this.dispose();
    if (key) this.home = key;
    if (flat.near && this.Room) this.room ??= new this.Room();
    const room = this.room;
    room?.prepare(flat);
    const ready = room?.ready ?? false;
    if (room && !ready && !room.people.failed) this.pending = true;
    const share = room?.fade.request(flat.near && ready) ?? 0;
    if (room?.fade.active) this.pending = true;
    if (this.pending) bodies.pending = true;
    if (!flat.near && !share) this.dispose();

    const covers = new Set<string>();
    for (const state of flat.beds) {
      const bed = state.plan.keeper, id = bed.cover.id;
      covers.add("duvet/" + id);
      if (state.stage !== "sleep" && state.stage !== "made" && !(bodies.traffic as BodyTraffic[])?.some(item => item.id === "duvet/" + id)) {
        this.hidden.add("bedding/" + id + "/sheet");
        if (share < 1 && state.gather < .6) bodies.traffic = [...bodies.traffic ?? [], leftCover(bed, state.straight)];
      }
    }
    if (room && (share || !flat.beds.length)) {
      const original = bodies.traffic as BodyTraffic[] | undefined;
      const kept = original?.filter(item => !item.id || !covers.has(item.id));
      bodies.traffic = [...room.update(flat, traffic ?? [], kept ?? [], seconds)];
      if (share < 1) this.outgoing = original?.filter(item => item.id && (covers.has(item.id) || room.people.showing(item.id))) ?? [];
    }
    return this.room;
  }

  visible(hidden: ReadonlySet<string> | null | undefined, indoor?: boolean, far = false): ReadonlySet<string> | null | undefined {
    if (!indoor) return hidden;
    const changed = !far && this.room && (this.room.fade.near.value || !this.home) ? this.room.replaced : undefined;
    return changed || this.hidden.size ? new Set([...hidden ?? [], ...this.hidden, ...changed ?? []]) : hidden;
  }

  dispose(): void {
    this.room?.dispose();
    this.room = undefined;
    delete this.home;
  }
}

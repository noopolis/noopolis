import { renderLook } from "../../core/index.ts";

import type { OpenFlat } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { leftCover } from "./bed-cover.ts";
import type { FlatRoom } from "./flat-room.ts";
import type { TrafficItem } from "./scene-input.ts";

/** Distance to the open room in metres. Only this gate asks for its close surfaces and fittings. */
export const flatDetail = (distanceMetres: number, open = false): boolean => renderLook() === "detailed" && distanceMetres < (open ? 10.5 : 9);

interface Parts { traffic?: TrafficItem[]; pending: boolean }

/** Held by one painter. Loading a module never holds a floor, a person or a graphics resource. */
export class FlatLayer {
  private Room?: typeof FlatRoom;
  private room: FlatRoom | undefined;
  private waiting = false;
  private failed = false;
  private hidden = new Set<string>();

  prepare(flat: OpenFlat | undefined, traffic: readonly BodyTraffic[] | undefined, bodies: Parts, seconds: number): FlatRoom | undefined {
    this.hidden.clear();
    if (!flat?.near) this.dispose();
    if (!flat || !flat.near && renderLook() !== "detailed") return;
    if (flat.near && !this.Room && !this.failed) {
      if (!this.waiting) {
        this.waiting = true;
        void import("./flat-room.ts").then(({ FlatRoom }) => { this.Room = FlatRoom; }, () => { this.failed = true; });
      }
      bodies.pending = true;
    }
    const room = flat.near && this.Room ? this.room ??= new this.Room() : undefined;
    const items = bodies.traffic as BodyTraffic[] | undefined;
    const kept = new Set<string>();
    for (const state of flat.beds) {
      const bed = state.plan.keeper, id = bed.cover.id;
      if (room) {
        this.hidden.add("bedding/" + id + "/pad");
        this.hidden.add("bedding/" + id + "/sheet");
        kept.add("duvet/" + id);
      } else if (state.stage !== "sleep" && state.stage !== "made" && !items?.some(item => item.id === "duvet/" + id)) {
        this.hidden.add("bedding/" + id + "/sheet");
        if (state.gather < .6) bodies.traffic = [...bodies.traffic ?? [], leftCover(bed, state.straight)];
      }
    }
    if (room) {
      if (flat.lockdown) for (const f of flat.fixtures) {
        if (!f.id || (f.name !== "cooker-60" && f.name !== "basin" && f.name !== "sink-60")) continue;
        this.hidden.add(f.id + "/trim");
        this.hidden.add(f.id + "/on");
      }
      if (items) bodies.traffic = items.filter(item => !item.id || !kept.has(item.id));
      bodies.traffic = [...room.update(flat, traffic ?? [], bodies.traffic ?? [], seconds)];
    }
    return room;
  }

  visible(hidden: ReadonlySet<string> | null | undefined, indoor?: boolean): ReadonlySet<string> | null | undefined {
    return indoor && this.hidden.size ? new Set([...hidden ?? [], ...this.hidden]) : hidden;
  }

  dispose(): void { this.room?.dispose(); this.room = undefined; }
}

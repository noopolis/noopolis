import { hash } from "./society-bodies.ts";
import type { GroceryPoint } from "@noopolis/model";

export const ROOM_WALK_SECONDS = 10;
export const UNAVAILABLE_DURING_ROOM_WALK: readonly string[] = ["go", "leave", "use", "hand", "take"];

// Legacy homes have a fixed approach time. A walk to a door that is shut ends in front of it.
// In shops we know the floor coordinates
// and can keep the shopper between shelves until the first frame at or past arrival.
export type IndoorWalk = number | {
  start: number; seconds: number; from?: GroceryPoint; to?: GroceryPoint; destination: string;
  active: () => boolean;
  settle: (cancelled: boolean) => void;
};

export function walkingSecondsLeft(world: { seconds(): number; roomWalks: ReadonlyMap<string, IndoorWalk> }, id: string) {
  const walk = world.roomWalks.get(id);
  if (walk === undefined) return 0;
  const elapsed = world.seconds() - (typeof walk === "number" ? walk : walk.start);
  if (elapsed < 0) return 0;
  return Math.max(0, (typeof walk === "number" ? ROOM_WALK_SECONDS : walk.seconds) - elapsed);
}

export function aislePosition(walk: IndoorWalk | undefined, now: number): GroceryPoint | undefined {
  if (typeof walk !== "object" || !walk.from || !walk.to) return;
  const k = Math.min(1, Math.max(0, (now - walk.start) / walk.seconds));
  return [walk.from[0] + k * (walk.to[0] - walk.from[0]), walk.from[1] + k * (walk.to[1] - walk.from[1])];
}

export function advanceAisles(walks: Map<string, IndoorWalk>, now: number, rewind: boolean) {
  for (const [id, walk] of walks) {
    if (typeof walk === "number") continue;
    const cancel = rewind || now < walk.start || !walk.active();
    if (!cancel && now < walk.start + walk.seconds) continue;
    walks.delete(id);
    walk.settle(cancel);
  }
}


// A recorded home has zones, not the renderer's furniture anchors. Estimate a
// path via the hall. In a studio, the kitchen and living space share a room.
const hall:Record<string,number>={"living room":2.4,kitchen:3.2,bedroom:4.7,bathroom:2.1,outside:5.2};
export function homeDistance(from:string|undefined,to:string,studio:boolean) {
  if (from===to) return 1;
  if (studio && (from==="kitchen" && to==="living room" || from==="living room" && to==="kitchen")) return 2.8;
  const path=(from ? hall[from] ?? 2.4 : 2.4)+(hall[to] ?? 2.4);
  return studio ? path*.82 : path;
}
export function homePace(seed:string,id:string,age:number|undefined) {
  const scale=age===undefined ? 1 : age>=70 ? .78 : age<11 ? .88 : 1;
  return (.91+.52*hash(seed+"/"+id+"/walking")/4294967296)*scale;
}
export function homeDuration(measured:boolean,metres:number,mps:number) {
  return measured ? Math.max(1,Math.ceil(metres/mps)) : ROOM_WALK_SECONDS;
}

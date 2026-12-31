import type { GroceryPoint } from "@noopolis/model";

export const ROOM_WALK_SECONDS = 10;
export const UNAVAILABLE_DURING_ROOM_WALK: readonly string[] = ["go", "leave", "use", "hand", "take"];

// Homes have a fixed approach time. In shops we know the floor coordinates
// and can keep the shopper between shelves until the first frame at or past arrival.
export type IndoorWalk = number | {
  start: number; seconds: number; from: GroceryPoint; to: GroceryPoint; destination: string;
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
  if (typeof walk !== "object") return;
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

// Used plates and cups that stand about in the homes, as the world of those who decide alone says: left in a room, taken
// to the sink, washed up. Looks only.
export interface LeftDish { what: "plate" | "cup"; of: string; room: string; sink?: boolean }

const standing = new Map<string, readonly LeftDish[]>();
const none: readonly LeftDish[] = [];

export function noteDishLeft(place: string, room: string, of: string, what: LeftDish["what"]): void {
  standing.set(place, [...dishesAt(place), { what, of, room }]);
}

/** The first dish of each of `owners` in a room goes to the sink, or away once it is washed. */
export function noteDishesCleared(place: string, room: string, owners: readonly string[], washed: boolean): void {
  const left = [...owners], stay: LeftDish[] = [], moved: LeftDish[] = [];
  for (const dish of dishesAt(place)) {
    const at = dish.room === room ? left.indexOf(dish.of) : -1;
    if (at < 0) { stay.push(dish); continue; }
    left.splice(at, 1);
    if (!washed) moved.push({ ...dish, room: "kitchen", sink: true });
  }
  standing.set(place, [...stay, ...moved]);
}

export const dishesAt = (place: string): readonly LeftDish[] => standing.get(place) ?? none;
export const clearMindDishes = (): void => standing.clear();

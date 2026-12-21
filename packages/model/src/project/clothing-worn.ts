// What an agent wears over a run, read from the world record alone (docs/clothing.md): a `dress` entry puts a garment
// on or takes one off, and an operator `edit` or a run's `holding` entry carries the whole outfit it leaves. The world
// view draws the outfit of the tick it shows, so a replay dresses a figure exactly as the record does.
import { checkedClothes, clothesSchema, garmentById, takeOffGarment, wearGarment, type Clothes } from "./clothing.ts";

/** A world record entry, as far as clothes go. */
export type WornEntry = { kind: string; tick?: number; agent?: unknown } & Record<string, unknown>;

/** A change of clothes: from `tick` on, `agent` wears `clothes`. */
export interface WornChange { agent: string; tick: number; clothes: Clothes }

const text = (value: unknown): string | undefined => (typeof value === "string" && value ? value : undefined);

/** The clothes `entry` leaves on its agent, who wore `clothes` before it; undefined when it does not touch them. */
export function wornAfter(clothes: Clothes, entry: WornEntry): Clothes | undefined {
  if (entry.kind === "dress") {
    const wears = text(entry["wears"]), off = text(entry["takesOff"]);
    if (wears) return garmentById(wears) ? wearGarment(clothes, wears) : undefined;
    return off ? takeOffGarment(clothes, off) : undefined;
  }
  if (entry.kind !== "edit" && entry.kind !== "holding") return undefined;
  const holding = entry["holding"];
  const parsed = holding && typeof holding === "object" && "clothes" in holding ? clothesSchema.safeParse(holding.clothes) : undefined;
  return parsed?.success ? checkedClothes(parsed.data) : undefined;
}

const same = (a: Clothes, b: Clothes): boolean => JSON.stringify(checkedClothes(a)) === JSON.stringify(checkedClothes(b));

/** Every change of clothes in `entries`, following what each agent wore before (`worn`, updated in place). An entry
 * that leaves an outfit as it was is no change. Entries without a tick count from the start of the run. */
export function wornChanges(worn: Map<string, Clothes>, entries: readonly WornEntry[]): WornChange[] {
  const changes: WornChange[] = [];
  for (const entry of entries) {
    const agent = text(entry.agent);
    if (!agent) continue;
    const before = worn.get(agent) ?? {}, after = wornAfter(before, entry);
    if (!after || same(before, after)) continue;
    worn.set(agent, after);
    changes.push({ agent, tick: entry.tick ?? 0, clothes: after });
  }
  return changes;
}

/** What `agent` wears at `tick`: its opening outfit changed by every record entry at or before that tick. */
export function wornAt(opening: Clothes | undefined, record: readonly WornEntry[], agent: string, tick: number): Clothes | undefined {
  const worn = new Map(opening ? [[agent, opening]] : []);
  wornChanges(worn, record.filter((entry) => entry.agent === agent && (entry.tick ?? 0) <= tick));
  return worn.get(agent);
}

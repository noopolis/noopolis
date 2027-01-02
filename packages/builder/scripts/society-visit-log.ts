import type { World, WorldEntry } from "./society-world.ts";

const MOVES = new Set(["go", "board", "leave", "arrive"]);

interface Log {
  read: number;
  last?: WorldEntry | undefined;
  moves: Map<string, { at: number; entry: WorldEntry }[]>;
  /** Each entry that no later one reaches in clock time. The record grows all day, this stays short. */
  late: { at: number; minute: number }[];
  session: number;
}
const logs = new WeakMap<WorldEntry[], Log>();

/** The moves of one person since the session or the day began, oldest first. Each entry of the record is read once:
 * every person asks at each decision. An entry with a later clock time than `minute` belongs to the day before. */
export function movesToday({ record }: Pick<World, "record">, id: string, minute: number): WorldEntry[] {
  let log = logs.get(record);
  // A reopened run puts saved entries in front of the record.
  if (!log || record[log.read - 1] !== log.last) logs.set(record, log = { read: 0, moves: new Map(), late: [], session: -1 });
  for (; log.read < record.length; log.read += 1) {
    const entry = record[log.read]!, at = log.read;
    if (entry.kind === "session") log.session = at;
    while (log.late.length && log.late.at(-1)!.minute <= entry.minute) log.late.pop();
    log.late.push({ at, minute: entry.minute });
    if (!MOVES.has(entry.kind) || typeof entry["agent"] !== "string") continue;
    const own = log.moves.get(entry["agent"]);
    if (own) own.push({ at, entry });
    else log.moves.set(entry["agent"], [{ at, entry }]);
  }
  log.last = record[log.read - 1];
  const from = Math.max(log.session, log.late.findLast(e => e.minute > minute)?.at ?? -1);
  const own = log.moves.get(id) ?? [];
  return own.slice(own.findLastIndex(move => move.at <= from) + 1).map(move => move.entry);
}

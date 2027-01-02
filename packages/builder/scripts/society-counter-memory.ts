import { counterNotice } from "@noopolis/model";
import type { AgentState } from "./society-world-types.ts";
import type { World } from "./society-world.ts";

/** Drain only notices present while building this observation. A sale which
 * arrives during an asynchronous decision belongs to the next observation. */
export function tillNotices(clerk: AgentState) {
  const pending = clerk.tillNotices;
  delete clerk.tillNotices;
  if (!pending?.length) return [];
  const available = [...clerk.notes];
  return pending.reverse().filter(({ notice }) => {
    const i = available.lastIndexOf(notice);
    if (i < 0) return false;
    available.splice(i, 1);
    return true;
  });
}

/** Personal memory, not a view of the accounts. Retain the last three witnessed
 * payments from this visit, only after the exact notice reached a prompt. */
export function recentCustomers(world: World, id: string, minute: number) {
  const place = world.placeOf(id), seen = new Set<string>(), notes: string[] = [];
  if (place?.kind !== "shop" || !world.isStaff(id, place)) return notes;
  for (let i = world.record.length - 1; i >= 0 && notes.length < 3; i--) {
    const row = world.record[i];
    if (!row || row.kind === "session" || (minute - row.minute + 1440) % 1440 > 30) break;
    if (row.agent === id) {
      if (row.kind === "go" || row.kind === "arrive" || row.kind === "sleep") break;
      if (row.kind === "wake" && Array.isArray(row.tillNotices)) {
        for (const key of row.tillNotices as unknown[]) if (typeof key === "string") seen.add(key);
      }
      continue;
    }
    if (row.kind !== "bank" || row.place !== place.id || !row.agent || !/^pay basket\b/u.test(String(row.action))) continue;
    const { counter } = counterNotice(row.counter);
    if (!counter?.staff.includes(id) || typeof row.payment !== "string" || !seen.has(row.payment)) continue;
    const note = row.time + " at this till " + counter.customer + " paid";
    if (!notes.includes(note)) notes.push(note);
  }
  return notes.reverse();
}

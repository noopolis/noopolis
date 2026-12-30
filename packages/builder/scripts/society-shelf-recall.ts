import { pantryStaple } from "@noopolis/model";
import { recallWords } from "./society-memory-recall.ts";
import type { HeardLine, World } from "./society-world.ts";

/** Anchor an already selected quote to earlier picks from the same visit.
 * No item from a companion's basket, current shelf or future receipt. */
export function shelfRecall(world: World, id: string, line: HeardLine, minute: number) {
  if (!line.read || !line.called || line.band !== "clear" || !line.speaker || !line.line
    || line.untilSec === undefined || !Number.isFinite(line.untilSec) || line.untilSec > world.seconds() || world.seconds() - line.untilSec > 600
    || world.places.get(line.place)?.kind !== "shop") return "";
  const terms = new Set([...recallWords(line.text)].filter(w => pantryStaple(w)));
  if (!terms.size) return "";
  const record = world.record, step = world.secondsPerTick();
  let spoke: number | undefined;
  const notes = new Map<string, string>();
  for (let i = record.length - 1; i >= 0; i--) {
    const e = record[i];
    if (!e || e.kind === "session" || (minute - e.minute + 1440) % 1440 > 21) break;
    if (spoke === undefined) {
      if (e.kind !== "say" || e.line !== line.line) continue;
      if (e.to !== id || e.text !== line.text || e.place !== line.place || !e.agent || world.nameOf(e.agent) !== line.speaker) break;
      spoke = e.tick;
      continue;
    }
    if (e.agent !== id) continue;
    if (e.kind === "arrive") break;
    if (e.kind !== "pick" || e.reserved || e.place !== line.place || e.tick >= spoke || typeof e.item !== "string"
      || !e.section || typeof e.section !== "string" || (step ? (spoke - e.tick) * step > 600 : (line.minute - e.minute + 1440) % 1440 > 10)) continue;
    const word = [...recallWords(e.item)].find(w => terms.has(w));
    if (!word || notes.has(word)) continue;
    notes.set(word, e.time + " you picked " + e.item + " in " + e.section + " before this remark");
    if (notes.size === 2) break;
  }
  return notes.size ? " (" + [...notes.values()].reverse().join(" · ") + ")" : "";
}

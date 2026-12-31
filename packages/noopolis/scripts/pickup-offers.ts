import { auditBehavior, buildBehaviorTrace, matchesItem } from "@noopolis/model";
import type { Choice } from "./decision-offers.ts";

// Link by speaker, tick and spoken words, with a unique occurrence on both
// sides. Expose only position and timing, never the utterance or the menu.
function offered(choice: Choice, item: string) {
  if (!choice.menu) return null;
  for (const label of choice.menu.take) if (matchesItem(label, item)) return true;
  return choice.menu.openTake ? null : false;
}

function follow(choices: Choice[], first: Choice, item: string, pickup: { seq: number | undefined; afterSec: number } | null,
  step: number, ticks: number, commandSeq: number[]) {
  const pickupSec = pickup?.afterSec ?? null;
  const later: Choice[] = [];
  for (const choice of choices) {
    if (choice.agent !== first.agent || choice.tick <= first.tick || choice.tick >= ticks) continue;
    const delay = (choice.tick - first.tick) * step;
    if (delay > Math.min(300, pickupSec ?? Infinity)) break;
    // A receipt can precede the verb acknowledgement in the same tick.
    // Include its request but no decision the actor makes with the item.
    const seq = commandSeq[choice.index];
    if (delay === pickupSec && (seq === undefined || pickup?.seq === undefined || seq > pickup.seq)) {
      if (choice.action.name === "take" && typeof choice.action.arguments.item === "string"
        && matchesItem(choice.action.arguments.item, item)) later.push(choice);
      break;
    }
    later.push(choice);
  }
  const view = (choice: Choice) => ({ command: choice.index + 1, afterSec: (choice.tick - first.tick) * step, listed: offered(choice, item) });
  const after = later.map(view), all = [view(first), ...after];
  const unknown = all.filter(c => c.listed === null).length;
  const firstListed = all.find(c => c.listed) ?? null;
  return { listed: offered(first, item), next: after[0] ?? null, later: after.length, laterListed: after.filter(c => c.listed).length,
    firstListed, unknown, everListed: firstListed ? true : unknown ? null : false, pickupSec };
}

/** A listed take is a specific affordance, not an obligation or a reliable
 * test of physical feasibility. Another route or preparation may suffice. */
export function pickupOffers(events: readonly Record<string, unknown>[], step: number, ticks: number, choices: Choice[]) {
  const trace = buildBehaviorTrace({ worldEvents: events, simSecondsPerTick: step, durationSec: step * ticks });
  const commandSeq = events.flatMap((e, i) => e.kind === "verb" ? [i + 1] : []);
  const plans = auditBehavior(trace).review.proposedPickups;
  const rows = [];
  let unlinked = 0;
  for (const p of plans.rows) {
    const spoken = p.seq === undefined ? undefined : events[p.seq - 1];
    const text = spoken?.text, tick = spoken?.tick;
    const lines = events.filter(e => e.kind === "say" && e.tick === tick && e.agent === p.agent && e.text === text);
    const matches = choices.filter(c => c.agent === p.agent && c.tick === tick && c.action.name === "say"
      && !c.action.arguments.on && c.action.arguments.text === text);
    const [first] = matches;
    if (!first || matches.length !== 1 || lines.length !== 1 || typeof text !== "string") { unlinked++; continue; }
    for (const [i, entry] of p.items.entries()) {
      rows.push({ command: first.index + 1, ordinal: i + 1, fullWindow: p.fullWindow, observedAfterSec: p.observedAfterSec,
        ...follow(choices, first, entry.item, entry.pickup, step, ticks, commandSeq) });
    }
  }
  return { lines: plans.summary.named, items: plans.summary.items, unlinked, linked: plans.summary.named - unlinked,
    listed: rows.filter(r => r.listed).length, nextListed: rows.filter(r => r.next?.listed).length,
    everListed: rows.filter(r => r.everListed).length, unknown: rows.filter(r => r.everListed === null).length, rows };
}

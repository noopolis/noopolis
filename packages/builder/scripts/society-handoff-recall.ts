import { clockTime } from "@noopolis/model";
import type { World, WorldEntry } from "./society-world.ts";

function reverseReceipt(rows: readonly WorldEntry[], give: WorldEntry, index: number) {
  if (!give.agent || !give.to || !give.item || !give.transferId || give.count !== 1) return;
  const same = (e: WorldEntry) => e.item === give.item && e.itemId === give.itemId && e.count === 1 && e.place === give.place;
  const inbound = rows.slice(0, index).findLast(e => e.kind === "take" && e.agent === give.agent && e.from === give.to && same(e));
  if (!inbound?.transferId || (give.minute - inbound.minute + 1440) % 1440 > 30) return;
  const received = rows.slice(index + 1).find(e => e.kind === "take" && e.agent === give.to && e.from === give.agent
    && e.transferId === give.transferId && same(e));
  return received && rows.some(e => e.kind === "hand" && e.agent === give.to && e.to === give.agent
    && e.transferId === inbound.transferId && same(e)) ? inbound : undefined;
}

/** Seeing someone again after a pause can bring back the conversation that
 * accompanied giving an item back. Quote the pair once. Matching labels
 * alone cannot tell us that it was the same copy, or that a project is done. */
export function handoffRecall(world: World, id: string, minute: number, past: string) {
  const place = world.placeOf(id), me = world.of(id), now = world.seconds();
  if (!place || place.kind !== "home" || !me.said.length || !Number.isFinite(now)) return "";
  const log = world.record;
  let start = log.length;
  while (start > 0) {
    const e = log[start - 1];
    if (!e || e.kind === "session" || (minute - e.minute + 1440) % 1440 > 60) break;
    start--;
  }
  const rows = log.slice(start);
  for (let i = rows.length - 1; i >= 0; i--) {
    const hand = rows[i], to = hand?.to;
    if (!hand || hand.kind !== "hand" || hand.agent !== id || typeof to !== "string" || hand.place !== place.id
      || !world.state.has(to) || !world.inSight(id, to)) continue;
    const first = reverseReceipt(rows, hand, i);
    if (!first) continue;
    const name = world.nameOf(to), own = me.said.findLast(s => s.addressed === name);
    if (!own || own.place !== place.id || !/[?？]/u.test(own.text) || own.text.length > 160 || past.includes(own.text)
      || own.untilSec === undefined || !Number.isFinite(own.untilSec) || now - own.untilSec > 1800) continue;
    // Briefly inspecting an object can span multiple decisions. With no
    // reliable step size we can only join events on the same tick.
    const step = world.secondsPerTick();
    const q = rows.findLastIndex(e => e.kind === "say" && e.agent === id && e.to === to && e.line === own.line
      && e.text === own.text && e.place === hand.place && (e.tick === hand.tick
        || (step !== undefined && step > 0 && Math.abs(e.tick - hand.tick) * step <= 15)));
    if (q <= rows.indexOf(first)) continue;
    const reply = me.heard.findLast(h => h.called && h.speaker === name);
    if (!reply?.read || reply.band !== "clear" || reply.place !== hand.place || reply.text.length > 160 || !reply.text
      || reply.startedSec === undefined || reply.untilSec === undefined || !Number.isFinite(reply.startedSec) || !Number.isFinite(reply.untilSec)
      || reply.startedSec < own.untilSec || reply.startedSec - own.untilSec > 30 || reply.untilSec < reply.startedSec || now - reply.untilSec < 300) continue;
    const answer = rows.findIndex((e, k) => k > q && e.kind === "say" && e.agent === to && e.to === id && e.line === reply.line);
    const end = own.untilSec;
    if (answer < 0 || me.heard.find(h => h.called && h.speaker === name && (h.startedSec ?? -Infinity) >= end) !== reply) continue;
    const after = rows.slice(answer + 1);
    if (!after.some(e => e.kind === "wake" && e.agent === id && Array.isArray(e.heardLines)
      && e.heardLines.includes(reply.line) && typeof e.text === "string" && e.text.includes("“" + reply.text + "”"))) continue;
    const cue = clockTime(own.minute) + " you asked " + name + " “" + own.text + "” and then heard “" + reply.text + "”";
    if (after.some(e => e.agent === id && ((e.kind === "wake" && typeof e.text === "string" && e.text.includes(cue))
      || (e.kind === "phone-presented" && e.from === to)))) continue;
    return cue;
  }
  return "";
}

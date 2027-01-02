import { clockTime, pantryStaple } from "@noopolis/model";
import { isGroceryItem } from "./society-home-rooms.ts";
import { recallWords } from "./society-memory-recall.ts";
import type { World, WorldEntry } from "./society-world.ts";

function purchased(row: WorldEntry, held: ReadonlySet<string>) {
  const names = new Set<string>();
  if (row.kind !== "bank" || !/^pay basket\b/iu.test(String(row.action)) || !Array.isArray(row.goods)) return names;
  for (const g of row.goods as unknown[]) {
    if (!g || typeof g !== "object" || !("label" in g) || typeof g.label !== "string" || !held.has(g.label)
      || !("count" in g) || typeof g.count !== "number" || !(g.count > 0)) continue;
    for (const word of recallWords(g.label)) if (pantryStaple(word)) names.add(word);
  }
  return names;
}

/** A familiar item in hand can recall an earlier conversation. Use a literal
 * exchange the buyer saw and participated in before buying it. No inference
 * about who should get the item or even whether the speaker wanted it. */
export function purchaseRecall(world: World, id: string, past: string, minute: number) {
  if (world.placeOf(id)?.kind !== "home") return "";
  const me = world.of(id), now = world.seconds();
  const held = new Set(me.items.filter(i => i.count > 0 && isGroceryItem(i)).map(i => i.label));
  if (!held.size || !Number.isFinite(now)) return "";
  const records = world.record, session = records.findLastIndex(e => e.kind === "session");
  const terms = new Set<string>();
  for (let i = records.length - 1; i > session; i--) {
    const row = records[i];
    if (!row || (minute - row.minute + 1440) % 1440 > 180) break;
    if (row.agent !== id) continue;
    if (row.kind === "bank") for (const word of purchased(row, held)) terms.add(word);
    if (row.kind !== "say" || !terms.size || typeof row.to !== "string" || typeof row.estimatedSpeechSec !== "number"
      || !Number.isFinite(row.estimatedSpeechSec) || row.estimatedSpeechSec <= 0) continue;
    const reply = me.said.find(s => s.line === row.line);
    if (!reply?.addressed || !Number.isFinite(reply.untilSec) || reply.untilSec === undefined || reply.text !== row.text
      || reply.text.length > 140 || now < reply.untilSec) continue;
    const began = reply.untilSec - row.estimatedSpeechSec;
    if (now - began > 10800) break;
    const repeated = [...recallWords(reply.text)].filter(w => terms.has(w));
    if (!repeated.length) continue;
    const heard = me.heard.findLast(h => h.called && h.speaker === reply.addressed && h.untilSec !== undefined
      && h.untilSec <= began && began - h.untilSec <= 120);
    if (!heard?.read || heard.band !== "clear" || heard.text.length > 160 || heard.untilSec === undefined
      || now - heard.untilSec > 10800 || now - heard.untilSec < 300 || past.includes(heard.text)) continue;
    const topics = [...recallWords(heard.text)].filter(w => pantryStaple(w));
    if (!topics.some(w => repeated.includes(w))) continue;
    const original = records.findLastIndex(e => e.kind === "say" && e.agent === row.to && e.to === id && e.line === heard.line);
    if (original <= session || original >= i) continue;
    const received = records.slice(original + 1, i).some(e => e.agent === id && e.kind === "wake"
      && Array.isArray(e.heardLines) && e.heardLines.includes(heard.line) && typeof e.text === "string" && e.text.includes("“" + heard.text + "”"));
    if (!received) continue;
    const changed = me.heard.slice(me.heard.indexOf(heard) + 1).some(h => h.called && h.speaker === heard.speaker &&
      (topics.some(word => recallWords(h.text).has(word)) || /\b(?:never mind|forget (?:it|that)|cancel|change of plan)\b/iu.test(h.text)));
    if (changed || records.slice(i).some(e => e.agent === id && e.kind === "phone-presented" && e.from === row.to)) continue;
    const quote = clockTime(heard.minute) + " " + reply.addressed + " said “" + heard.text + "” and you replied “" + reply.text + "”";
    // A question about an item or the shopping can revive this once after two full clock minutes.
    const prior = records.slice(i).filter(e => e.kind === "wake" && e.agent === id && typeof e.text === "string" && e.text.includes(quote));
    const previous = prior.at(-1);
    if (previous && (prior.length >= 2 || (minute - previous.minute + 1440) % 1440 < 3
      || !me.heard.some(h => !h.read && h.called && h.band === "clear" && (
        topics.some(word => recallWords(h.text).has(word)) ||
        /\b(?:groceries|shopping|bags?|pantry|unpack|put (?:these|those|them|it) away|which ones?)\b/iu.test(h.text))))) continue;
    return quote;
  }
  return "";
}

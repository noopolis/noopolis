import type { ActionEvent, BehaviorTrace, SpeechEvent, TransferEvent } from "./behavior-types.ts";

const key = (place: string, item: string) => JSON.stringify([place, item]);
const label = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/['’]/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^(?:the|a|an) /u, "");
const mentions = (text: string, item: string) => !!label(item) && (" " + label(text) + " ").includes(" " + label(item) + " ");
const order = (a: { t: number; seq?: number | undefined }, b: { t: number; seq?: number | undefined }) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0);

/** What was said after a physical refusal inside one recorded decision? The line may acknowledge the
 * failure, contradict it, or concern something else. Same-tick order alone cannot prove replanning. */
export function speechAfterRefusal(trace: BehaviorTrace) {
  interface Turn { beat: number | undefined; failed: ActionEvent[]; lines: SpeechEvent[] }
  const turns = new Map<string, Turn>();
  const items = [
    ...trace.sense.map(({ t, seq, agent, beat }) => ({ t, seq, agent, beat, kind: "prompt" as const })),
    ...trace.mind.filter(d => d.kind === "decision").map(({ t, seq, agent, beat }) => ({ t, seq, agent, beat, kind: "decision" as const })),
    ...trace.action.filter(a => !a.ok && ["hand", "take", "use", "go", "leave"].includes(a.verb)),
    ...trace.speech.filter(s => s.kind === "say"),
  ].sort(order);
  const rows = [];
  for (const item of items) {
    const { agent } = item;
    if ("verb" in item) { turns.get(agent)?.failed.push(item); continue; }
    if (item.kind === "prompt") { turns.set(agent, { beat: item.beat, failed: [], lines: [] }); continue; }
    const turn = turns.get(agent);
    if (!turn) continue;
    if (item.kind === "say") { turn.lines.push(item); continue; }
    if (item.kind !== "decision") continue;
    turns.delete(agent);
    if (item.beat !== undefined && turn.beat !== undefined && item.beat !== turn.beat) continue;
    for (const failed of turn.failed) {
      const said = turn.lines.find(line => order(failed, line) < 0);
      if (!said) continue;
      rows.push({ agent, place: failed.place, clock: failed.clock, earlier: failed.t, t: said.t, spokenAt: said.clock,
        verb: failed.verb, item: failed.item, to: failed.to, outcomeSource: failed.outcomeSource ?? "unknown",
        repeatsItem: mentions(said.text, failed.item), repeatsTarget: mentions(said.text, failed.to), text: said.text });
    }
  }
  return rows;
}

type ItemRow = ActionEvent | TransferEvent;

/** Join only unambiguous suffixes observed in a place. If both red and blue pens appear,
 * "pens" stays separate. Even a unique spelling match need not refer to one physical object. */
function labelsInPlace(rows: ItemRow[]) {
  const expansions = new Map<string, Set<string>>();
  for (const { place, item } of rows) {
    const words = label(item).split(" ");
    for (let i = 1; i < words.length; i++) {
      const tail = key(place, words.slice(i).join(" "));
      const variants = expansions.get(tail) ?? new Set<string>();
      variants.add(words.slice(i - 1).join(" "));
      expansions.set(tail, variants);
    }
  }
  return (row: ItemRow) => {
    let name = label(row.item);
    for (;;) {
      const options = expansions.get(key(row.place, name));
      if (options?.size !== 1) return name;
      name = [...options][0] ?? name;
    }
  };
}

/** Follow pickup attempts beyond short retry bursts. An observable change in handling closes a
 * sequence. "Used" does not mean anyone received the object, nor that it is the same copy. */
export function pickupHistory(trace: BehaviorTrace) {
  const rows: ItemRow[] = [
    ...trace.action.filter(a => a.verb === "take" || a.verb === "pick" || (a.verb === "use" && a.ok)),
    ...trace.transfers ?? [],
  ].filter(r => r.place && label(r.item)).sort(order);
  const resolve = labelsInPlace(rows);
  const open = new Map<string, ActionEvent[]>();
  const summarize = (attempts: ActionEvent[], next?: ItemRow) => {
    const first = attempts[0], last = attempts.at(-1);
    if (!first || !last || attempts.length < 2) return [];
    const names = [...new Set(attempts.map(a => a.item))];
    const later = next && { t: next.t, clock: next.clock, agent: next.agent, item: next.item,
      kind: "kind" in next ? next.kind : next.verb, room: "room" in next ? next.room : next.spot };
    return [{ earlier: first.t, t: last.t, clock: first.clock, lastClock: last.clock, place: first.place, item: first.item,
      names, attempts: attempts.length, people: [...new Set(attempts.map(a => a.agent))], durationSec: last.t - first.t,
      next: later ?? null, details: attempts.map(({ agent, item, room, clock }) => ({ agent, item, room, clock })) }];
  };
  const result = [];
  for (const row of rows) {
    const id = key(row.place, resolve(row));
    const group = open.get(id) ?? [];
    if ("verb" in row && !row.ok) {
      if (group.length && row.t - (group.at(-1)?.t ?? 0) > 1800) {
        result.push(...summarize(group));
        group.length = 0;
      }
      group.push(row);
      open.set(id, group);
    } else {
      const close = row.t - (group.at(-1)?.t ?? 0) <= 1800;
      result.push(...summarize(group, close ? row : undefined));
      open.delete(id);
    }
  }
  for (const group of open.values()) result.push(...summarize(group));
  return result.sort((a, b) => a.earlier - b.earlier);
}

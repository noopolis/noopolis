import { offerSource } from "./society-offers.ts";
import { packageLabel, type Item } from "@noopolis/model";
import type { DecisionTargets } from "./chat-decision.ts";
import type { Offer, WorldEntry } from "./society-world-types.ts";

/** A body can process several provider rounds between wake and decided,
 * even in one tick. A standalone tool has no open decision to constrain. */
function currentActions(record: readonly WorldEntry[], id: string, tick: number) {
  const rows: WorldEntry[] = [];
  let latest = tick;
  for (let i = record.length - 1; i >= 0; i--) {
    const e = record[i];
    if (!e || e.kind === "session") break;
    if (e.agent !== id) continue;
    if (e.tick > latest) break;
    latest = e.tick;
    if (e.kind === "wake") return rows;
    if (e.kind === "decided") break;
    rows.push(e);
  }
  return [];
}

export function movedThisDecision(record: readonly WorldEntry[], id: string, tick: number) {
  return currentActions(record, id, tick).some(e => e.kind === "verb" && e.ok === true &&
    (e.verb === "go" || e.verb === "leave") && e.effect !== "wait");
}

// Only an outstanding offer made inside this wake needs a response window.
// A receipt, a new wake or a change in custody releases the giver.
export function offeredThisDecision(record: readonly WorldEntry[], id: string, tick: number, offers: readonly Offer[], items: readonly Item[]) {
  if (!offers.some(o => o.from === id)) return [];
  const actions = currentActions(record, id, tick);
  return offers.filter(o => o.from === id && o.transferId && offerSource(items, o.item)
    && actions.some(e => e.kind === "hand" && e.transferId === o.transferId));
}

export function canSetDown(item: Item, count: number, fresh: readonly Offer[]) {
  return fresh.every(o => !offerSource([item], o.item) || item.count - count >= o.item.count);
}

/** An exact retry in an open decision is still the same instruction.
 * Match the posted recipient id and amount, even if the request used a
 * different name. Standalone payments and later decisions stay separate. */
export function sentThisDecision(record: readonly WorldEntry[], id: string, tick: number) {
  const sent = new Map<string, Set<number>>();
  for (const e of currentActions(record, id, tick)) {
    if (e.kind !== "bank" || e.to !== "person" || e.from !== "account" || typeof e.party !== "string"
      || typeof e.sum !== "number" || typeof e.action !== "string" || !/^transfer \d+ to /iu.test(e.action)) continue;
    const sums = sent.get(e.party) ?? new Set<number>();
    sums.add(e.sum);
    sent.set(e.party, sums);
  }
  return sent;
}

const listed = (field?: string[]) => field?.filter(s => s !== "none") ?? [];

/** An item already extended to one person can still be offered to
 * someone else, set down, or replaced by a different quantity. The
 * receiving person retains the option to take it. */
export function openHandChoices(targets: DecisionTargets, offers: readonly Offer[], handles: ReadonlyMap<string, string>, id: string, noDeposit: ReadonlySet<string> = new Set()) {
  const pending = new Map<string, Set<string>>();
  for (const o of offers) {
    const to = handles.get(o.to);
    if (!to || o.from !== id || (o.item.kind !== "money" && o.item.count !== 1)) continue;
    const label = o.item.kind === "money" ? o.item.label + " " + o.item.count : packageLabel(o.item);
    const people = pending.get(label) ?? new Set<string>();
    people.add("@" + to);
    pending.set(label, people);
  }
  if (!pending.size && !noDeposit.size) return targets;
  const destinations = listed(targets.fields["hand.to"]);
  const byItem = new Map(listed(targets.fields["hand.item"]).map(label =>
    [label, destinations.filter(to => !pending.get(label)?.has(to) && (to.startsWith("@") || !noDeposit.has(label)))]));
  if ([...byItem.values()].some(v => v.length < destinations.length)) setChoices(targets, byItem);
  return targets;
}

/** A basket item may go back on its own shelf. It cannot be given away
 * until paid for. An identically labelled paid item can support both. */
export function addShelfChoices(targets: DecisionTargets, returns: readonly string[]) {
  const restricted = targets.dependent?.["hand.to"];
  const destinations = listed(targets.fields["hand.to"]);
  const byItem = new Map(listed(targets.fields["hand.item"]).map(item =>
    [item, restricted?.options[item] ?? destinations]));
  for (const item of new Set(returns)) byItem.set(item, [...byItem.get(item) ?? [], "shelf"]);
  setChoices(targets, byItem);
}

function setChoices(targets: DecisionTargets, pairs: Map<string, string[]>) {
  const valid = [...pairs].filter(([, destinations]) => destinations.length);
  const all = [...new Set(valid.flatMap(([, destinations]) => destinations))];
  targets.fields["hand.item"] = valid.length ? valid.map(([item]) => item) : ["none"];
  targets.fields["hand.to"] = all.length ? all : ["none"];
  targets.dependent ??= {};
  if (valid.some(([, destinations]) => destinations.length !== all.length))
    targets.dependent["hand.to"] = { on: "item", options: Object.fromEntries(valid) };
  else delete targets.dependent["hand.to"];
}

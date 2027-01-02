import { pantryStaple, pantryUnitsPerPackage } from "../behavior/pantry.ts";
import type { BehaviorTrace, GoodsChange, MindEvent, TransferEvent } from "./behavior-types.ts";
import type { followItems } from "./item-follow-through.ts";
import { traceStart } from "./activity-evidence.ts";

/** A second pick can be intentional. It is not a second payment, and a
 * matching label says nothing about whom the buyer meant to supply. */
export function repeatShopping(trace: BehaviorTrace, history: ReturnType<typeof followItems>) {
  const stored = (trace.stockChanges ?? []).filter(g => g.kind === "unpacked");
  const rows = [], end = traceStart(trace) + trace.durationSec;
  let linked = 0, other = 0, observed = 0, checks = 0;
  for (const g of stored) {
    const paths = history.filter(b => b.item === g.item && b.steps[0]?.kind === "purchased"
      && b.steps.some(s => s.seq === g.seq && s.kind === "unpacked"));
    const buyers = new Set(paths.map(b => b.steps[0]?.agent).filter((x): x is string => !!x));
    for (const buyer of buyers) {
      linked++;
      if (buyer !== g.agent) other++;
      if (end - g.t >= 1800) observed++;
      const actions = trace.action.filter(a => a.agent === buyer && (a.seq ?? 0) > g.seq && a.t - g.t <= 1800);
      const pick = actions.find(a => a.ok && a.verb === "pick" && a.item === g.item);
      const fridge = actions.find(a => a.ok && a.place === g.place && a.verb === "use" && a.requestedAction === "check fridge"
        && (!pick || (a.seq ?? 0) < (pick.seq ?? 0)));
      if (fridge) checks++;
      if (!pick) continue;
      const paid = trace.stockChanges?.some(e => e.kind === "purchased" && e.item === g.item
        && e.agent === buyer && e.place === pick.place && e.seq > (pick.seq ?? Infinity)) ?? false;
      rows.push({ buyer, storedBy: g.agent, place: g.place, item: g.item, earlier: g.t, t: pick.t, clock: pick.clock, paid,
        checkedFridge: fridge?.clock ?? null, ambiguous: buyers.size > 1 || paths.some(b => b.ambiguous) });
    }
  }
  return { events: stored.length, linked, other, observed, checks, rows };
}

type Point = { t: number; clock: string; agent: string; place: string };
const str = (v: unknown) => typeof v === "string" ? v.trim() : "";
const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
export function recordPantry(ev: Record<string, unknown>, point: Point & { seq: number }): MindEvent {
  const place = str(ev.homeId) || point.place, item = str(ev.item), taskId = str(ev.taskId);
  const remaining = number(ev.remaining), count = number(ev.added);
  const rem = remaining === null ? "" : " (rem=" + remaining + ")";
  const changes = { staple: item, sourceLabel: str(ev.sourceLabel), taskId, remaining };
  return { ...point, agent: point.agent || place, kind: "pantry", place, winner: str(ev.action), pushesCount: 0,
    text: str(ev.text) || (item + rem).trim(),
    ...(ev.action === "pantry-restocked" && count && Number.isSafeInteger(count) && count > 0 ? { addition: { ...changes, count } } : {}),
    ...(ev.action === "pantry-withdrawn" && { withdrawal: { ...changes, removed: number(ev.removed) ?? 0,
      ...(str(ev.forAgent) && { forAgent: str(ev.forAgent) }) } }),
    ...(ev.action === "pantry-consumed" || ev.action === "pantry-prepared" ? { portion: { taskId, item, remaining, count: number(ev.portions) ?? 1 } } : {}),
    // A plate carried away was cooked food, whatever its name.
    ...(ev.action === "pantry-served" && { portion: { taskId, item: "prepared", remaining, count: number(ev.removed) ?? 0 } }),
  };
}

type Lot = { source: GoodsChange; whole: number; units: number };
const key = (place: string, staple: string) => JSON.stringify([place, staple]);

/** Reconstruct whole packages from the unpack ledger. Initial portions
 * are never packages. Use the recorded balance after consumption, reserving
 * complete newer packages first. A later restock cannot re-seal a carton. */
export function pantryRetrievals(trace: BehaviorTrace, verified: ReadonlySet<string>) {
  const takes = (trace.transfers ?? []).filter(s => s.pantryTask);
  const unmatched = new Set<TransferEvent>(takes);
  const errors: (Point & { summary: string })[] = [];
  const withdrawals = [];
  const issue = ({ agent, place, t, clock }: Point, summary: string) => errors.push({ agent, place, t, clock, summary });
  const pantry = trace.mind.filter(m => m.kind === "pantry");
  if (takes.length || pantry.some(m => m.withdrawal)) {
    const lots = new Map<string, Lot[]>(), counts = new Map<string, number>();
    const ends = new Map((trace.tasks ?? []).filter(t => t.kind !== "start").map(t => [t.taskId, t.seq]));
    const started = (trace.tasks ?? []).filter(t => t.kind === "start" && t.ingredient);
    const events: (GoodsChange | MindEvent)[] = [...pantry, ...trace.stockChanges ?? []];
    for (const e of events.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))) {
      if (e.kind === "unpacked" && e.taskId && e.tracksStock && verified.has(e.taskId)) {
        const k = key(e.place, pantryStaple(e.item) ?? ""), group = lots.get(k) ?? [];
        group.push({ source: e, whole: e.count, units: pantryUnitsPerPackage(e.item) });
        lots.set(k, group);
      }
      if (e.kind !== "pantry") continue;
      const w = e.withdrawal, consumed = e.winner === "pantry-consumed" ? e.portion : undefined;
      const staple = w?.staple ?? e.addition?.staple ?? consumed?.item;
      if (!staple) continue;
      const k = key(e.place, staple), items = lots.get(k) ?? [];
      const previous = counts.get(k);
      const remaining = w?.remaining ?? e.addition?.remaining ?? consumed?.remaining;
      if (remaining == null || !Number.isSafeInteger(remaining) || remaining < 0) counts.delete(k);
      else counts.set(k, remaining);
      if (consumed) {
        let available = counts.get(k) ?? 0;
        for (const lot of items.toReversed()) {
          const before = lot.whole * lot.units;
          lot.whole = Math.min(lot.whole, Math.floor(available / lot.units));
          available = Math.max(0, available - before);
        }
      }
      if (!w) continue;
      const seq = e.seq ?? 0;
      const held = started.filter(t => t.place === e.place && t.ingredient === staple && t.seq < seq && (ends.get(t.taskId) ?? Infinity) > seq).length;
      const take = takes.find(t => unmatched.has(t) && t.kind === "take" && t.pantryTask === w.taskId && t.agent === e.agent
        && t.place === e.place && t.spot === "kitchen" && t.t === e.t && t.seq > seq && t.item === w.sourceLabel
        && t.forAgent === w.forAgent && !t.from && !t.to && !t.openingItem && !t.itemId && !t.transferId);
      if (take) unmatched.delete(take);
      const lot = items.find(l => l.source.taskId === w.taskId && l.source.item === w.sourceLabel && l.source.forAgent === w.forAgent);
      const n = take?.count ?? 0;
      const newer = lot ? items.slice(items.indexOf(lot) + 1).reduce((s, l) => s + l.whole * l.units, 0) : 0;
      const valid = !!lot && Number.isSafeInteger(n) && n > 0 && n <= lot.whole && n * lot.units === w.removed
        && previous !== undefined && previous - w.removed === remaining && remaining >= held + newer;
      if (valid) lot.whole -= n;
      else issue(e, "pantry withdrawal disagrees with stored packages, unreserved stock or pickup");
      withdrawals.push({ agent: e.agent, place: e.place, t: e.t, earlier: lot?.source.t ?? e.t, clock: e.clock,
        taskId: w.taskId, item: w.sourceLabel, count: n, units: w.removed, valid, pickupSeq: take?.seq ?? null });
    }
    for (const t of unmatched) issue(t, "pantry pickup without a matching withdrawal");
  }
  return { errors, withdrawals };
}

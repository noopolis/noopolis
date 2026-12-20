// The 24 hour window behind Mood and Energy: every eligible reading by simulated time, kept apart from the chart's capped
// history. One entry a tick holds a group's person count, mood total and people at or below each energy threshold; running
// totals make a read O(1), and a person's last sighting makes "distinct people in the period" exact. The entries are bounded:
// past MAX_ENTRIES the oldest neighbours merge, which widens `resolution` (ticks an entry may span) and nothing else.
import { HEALTH_THRESHOLDS, type HealthThreshold } from "./instrument-vitals.ts";

export const WINDOW_MINUTES = 24 * 60;
/** One day of five second ticks. Slower ticks stay exact; faster ones merge. */
export const MAX_ENTRIES = 17_280;

interface Entry { tick: number; minute: number; n: number; mood: number; low: Record<HealthThreshold, number>; /** Who was in the group, and who of them at or below each threshold, so a replay can count the people up to its tick. */ ids: readonly string[]; lowIds: Record<HealthThreshold, readonly string[]> }
/** An entry as saved with a page that may reopen: people are named by their place in `people`. */
export interface SavedEntry { tick: number; minute: number; n: number; mood: number; ids: number[]; low: [number[], number[], number[]] }
export interface SavedWindow { people: string[]; resolution: number; entries: SavedEntry[]; /** The newest minute whose entry had left the window as too old (null: none had), so a replay of an older moment knows its history is gone. */ dropped?: number | null; /** Older saves only: the minute of a stretch their page had not read, replaced by the store-wide `unread` list. */ unreadEnd?: number | null }
export interface WindowStats {
  samples: number; ticks: number; value: number;
  /** Ticks one entry may span: 1 is exact to the tick. */
  resolution: number;
  /** True when a tick inside this window was never read by any page (a reopened page whose saved readings were not kept): the figure covers less than it says. */
  partial: boolean;
}

/** Minutes are rounded to a microminute so a 5 second tick (a twelfth of a minute) compares equal to itself however it was computed. */
const snap = (minute: number): number => Math.round(minute * 1e6) / 1e6;
const zeroLow = (): Record<HealthThreshold, number> => ({ 30: 0, 44: 0, 60: 0 });

/** What a window reads; a place's own window and the combined window of a district or city both answer it. */
export interface WindowView {
  stats(now: number): WindowStats | null;
  lowShare(t: HealthThreshold, now: number): { low: number; of: number };
  distinct(now: number): Set<string>;
  distinctLow(t: HealthThreshold, now: number): Set<string>;
  /** The same window as a replay at `tick` sees it: only what was read by then, ending at the last minute read by then. */
  at(tick: number): WindowView;
}

/** Several places' windows read as one: person readings add, and a person seen in two places counts once. */
export function combineWindows(parts: readonly WindowView[]): WindowView {
  return {
    stats(now) {
      const all = parts.flatMap((p) => p.stats(now) ?? []);
      const samples = all.reduce((n, x) => n + x.samples, 0);
      return samples > 0 ? { samples, ticks: all.reduce((n, x) => n + x.ticks, 0), value: all.reduce((n, x) => n + x.value * x.samples, 0) / samples, resolution: Math.max(...all.map((x) => x.resolution)), partial: all.some((x) => x.partial) } : null;
    },
    lowShare: (t, now) => parts.reduce((sum, p) => { const s = p.lowShare(t, now); return { low: sum.low + s.low, of: sum.of + s.of }; }, { low: 0, of: 0 }),
    distinct: (now) => new Set(parts.flatMap((p) => [...p.distinct(now)])),
    distinctLow: (t, now) => new Set(parts.flatMap((p) => [...p.distinctLow(t, now)])),
    at: (tick) => combineWindows(parts.map((p) => p.at(tick))),
  };
}

/** Ticks no page ever read, as [first, last] runs: the run's own record of where its observation has holes (store-wide, so every place shares it). */
export class UnreadTicks {
  intervals: [number, number][] = [];
  add(first: number, last: number): void {
    if (last < first) return;
    this.intervals.push([first, last]);
    this.intervals.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const [a, b] of this.intervals) {
      const top = merged.at(-1);
      if (top && a <= top[1] + 1) top[1] = Math.max(top[1], b); else merged.push([a, b]);
    }
    this.intervals = merged;
  }
  /** Whether any unread tick falls in first..last. */
  overlaps(first: number, last: number): boolean {
    return this.intervals.some(([a, b]) => a <= last && b >= first);
  }
  clear(): void { this.intervals = []; }
}

export class PlaceWindow implements WindowView {
  private entries: Entry[] = [];
  private head = 0;
  private n = 0;
  private mood = 0;
  private low = zeroLow();
  private resolution = 1;
  /** The run's unread ticks, shared by every place of the store. */
  unread = new UnreadTicks();
  private perTick = 0;
  /** The newest minute whose entry left the window as too old: a replay needing anything at or before it has lost part of its 24 hours. */
  private dropped = -Infinity;
  /** The simulated minute each person was last seen in a group, and last seen at or below each threshold. */
  private seen = new Map<string, number>();
  private seenLow: Record<HealthThreshold, Map<string, number>> = { 30: new Map(), 44: new Map(), 60: new Map() };
  /** What each person in the newest entry was last seen at before it, so replacing that tick can put it back. */
  private undo: { tick: number; seen: Map<string, number | undefined>; low: Record<HealthThreshold, Map<string, number | undefined>> } | undefined;

  /** Adds one tick's group, replacing an entry already held for that tick. `ids` are the people in it, `lowIds` those at or below each threshold. */
  add(tick: number, minute: number, n: number, mood: number, ids: readonly string[], lowIds: Record<HealthThreshold, readonly string[]>): void {
    minute = snap(minute);
    if (tick > 0) this.perTick = minute / tick;
    this.clearTick(tick);
    const seen = new Map<string, number | undefined>(), seenLow: Record<HealthThreshold, Map<string, number | undefined>> = { 30: new Map(), 44: new Map(), 60: new Map() };
    this.undo = { tick, seen, low: seenLow };
    for (const id of ids) seen.set(id, this.seen.get(id));
    for (const t of HEALTH_THRESHOLDS) for (const id of lowIds[t]) seenLow[t].set(id, this.seenLow[t].get(id));
    const low = zeroLow();
    for (const t of HEALTH_THRESHOLDS) low[t] = lowIds[t].length;
    const entry: Entry = { tick, minute, n, mood, low, ids, lowIds: { 30: [...lowIds[30]], 44: [...lowIds[44]], 60: [...lowIds[60]] } };
    this.entries.push(entry);
    this.n += n;
    this.mood += mood;
    for (const t of HEALTH_THRESHOLDS) this.low[t] += low[t];
    for (const id of ids) this.seen.set(id, minute);
    for (const t of HEALTH_THRESHOLDS) for (const id of lowIds[t]) this.seenLow[t].set(id, minute);
    this.expire(minute);
    if (this.entries.length - this.head > MAX_ENTRIES) this.merge();
  }

  /** Forgets the entry held for `tick` (the newest) and the sightings it made, as when a later frame of that tick has no eligible group. */
  clearTick(tick: number): void {
    const last = this.entries.at(-1);
    if (!last || last.tick !== tick || this.entries.length - this.head === 0) return;
    this.drop(this.entries.pop()!);
    const undo = this.undo;
    if (undo && undo.tick === tick) {
      const put = (map: Map<string, number>, was: Map<string, number | undefined>): void => { for (const [id, at] of was) { if (at === undefined) map.delete(id); else map.set(id, at); } };
      put(this.seen, undo.seen);
      for (const t of HEALTH_THRESHOLDS) put(this.seenLow[t], undo.low[t]);
    }
    this.undo = undefined;
  }

  private drop(e: Entry): void {
    this.n -= e.n;
    this.mood -= e.mood;
    for (const t of HEALTH_THRESHOLDS) this.low[t] -= e.low[t];
  }

  /** Entries at or before `now - 24 h` leave: the window is (now - 24 h, now]. */
  private trim(now: number): void {
    const cutoff = snap(now - WINDOW_MINUTES);
    while (this.head < this.entries.length && this.entries[this.head]!.minute <= cutoff) { this.dropped = Math.max(this.dropped, this.entries[this.head]!.minute); this.drop(this.entries[this.head++]!); }
    if (this.head > 1024) { this.entries = this.entries.slice(this.head); this.head = 0; }
  }

  private expire(now: number): void {
    this.trim(now);
    const cutoff = snap(now - WINDOW_MINUTES);
    for (const map of [this.seen, ...Object.values(this.seenLow)]) for (const [id, at] of map) if (at <= cutoff) map.delete(id);
  }

  private merge(): void {
    const live = this.entries.slice(this.head);
    const merged: Entry[] = [];
    for (let i = 0; i < live.length; i += 2) {
      const a = live[i]!;
      const b = live[i + 1];
      merged.push(b ? { tick: b.tick, minute: b.minute, n: a.n + b.n, mood: a.mood + b.mood, low: { 30: a.low[30] + b.low[30], 44: a.low[44] + b.low[44], 60: a.low[60] + b.low[60] }, ids: [...new Set([...a.ids, ...b.ids])], lowIds: { 30: [...new Set([...a.lowIds[30], ...b.lowIds[30]])], 44: [...new Set([...a.lowIds[44], ...b.lowIds[44]])], 60: [...new Set([...a.lowIds[60], ...b.lowIds[60]])] } } : a);
    }
    this.entries = merged;
    this.head = 0;
    this.resolution *= 2;
  }

  /** The mood average over the window ending at `now` (a simulated minute), or null with nothing in it. */
  stats(now: number): WindowStats | null {
    this.trim(now);
    return this.n > 0 ? { samples: this.n, ticks: this.entries.length - this.head, value: this.mood / this.n, resolution: this.resolution, partial: this.partialAt(this.perTick > 0 ? Math.round(now / this.perTick) : 0) } : null;
  }

  /** Whether any tick of the 24 hours ending at tick `end` was never read by any page. Whole seconds and whole ticks only, so no tick length moves the edge. */
  private partialAt(end: number): boolean {
    if (this.perTick <= 0) return false;
    const seconds = Math.max(1, Math.round(this.perTick * 60));
    // A tick is in the window when fewer than 24 hours (86,400 s) lie between it and the end: (end - tick) * seconds < 86,400.
    const back = Math.ceil(86_400 / seconds) - 1;
    return this.unread.overlaps(Math.max(0, end - back), end);
  }

  /** Person readings at or below the threshold in the window, over person readings. */
  lowShare(t: HealthThreshold, now: number): { low: number; of: number } {
    this.trim(now);
    return { low: this.low[t], of: this.n };
  }

  /** People seen in the window ending at `now`. */
  distinct(now: number): Set<string> {
    return new Set([...this.seen].filter(([, at]) => at > snap(now - WINDOW_MINUTES)).map(([id]) => id));
  }

  distinctLow(t: HealthThreshold, now: number): Set<string> {
    return new Set([...this.seenLow[t]].filter(([, at]) => at > snap(now - WINDOW_MINUTES)).map(([id]) => id));
  }

  /** The window a replay at `tick` sees: nothing read after it, and the 24 hours ending at the last minute read by then. */
  at(tick: number): WindowView {
    const upTo = this.entries.slice(this.head).filter((e) => e.tick <= tick);
    const end = upTo.at(-1)?.minute;
    const cutoff = end === undefined ? 0 : snap(end - WINDOW_MINUTES);
    // A replay older than the window the page kept has lost part of its 24 hours: it reads none rather than a short one.
    const lost = this.dropped > cutoff;
    const inside = lost ? [] : upTo.filter((e) => e.minute > cutoff);
    const resolution = this.resolution;
    const partial = this.partialAt(tick);
    const people = (pick: (e: Entry) => readonly string[]): Set<string> => new Set(inside.flatMap(pick));
    const view: WindowView = {
      stats: () => {
        const n = inside.reduce((sum, e) => sum + e.n, 0);
        return n > 0 ? { samples: n, ticks: inside.length, value: inside.reduce((sum, e) => sum + e.mood, 0) / n, resolution, partial } : null;
      },
      lowShare: (t) => ({ low: inside.reduce((sum, e) => sum + e.low[t], 0), of: inside.reduce((sum, e) => sum + e.n, 0) }),
      distinct: () => people((e) => e.ids),
      distinctLow: (t) => people((e) => e.lowIds[t]),
      at: (earlier) => this.at(Math.min(earlier, tick)),
    };
    return view;
  }

  /** Everything the window holds, for a page that reopens mid-run. People are listed once and entries point at them. */
  save(): SavedWindow {
    const people: string[] = [], index = new Map<string, number>();
    const ref = (id: string): number => { let at = index.get(id); if (at === undefined) { at = people.length; people.push(id); index.set(id, at); } return at; };
    const entries = this.entries.slice(this.head).map((e): SavedEntry => ({ tick: e.tick, minute: e.minute, n: e.n, mood: e.mood, ids: e.ids.map(ref), low: [e.lowIds[30].map(ref), e.lowIds[44].map(ref), e.lowIds[60].map(ref)] }));
    return { people, resolution: this.resolution, entries, dropped: Number.isFinite(this.dropped) ? this.dropped : null };
  }

  /** Puts a saved window back into an empty one, keeping only the entries read by `tick`. Anything else is dropped, never repaired. */
  restore(saved: SavedWindow, tick: number, tickMinutes: number): void {
    if (this.entries.length - this.head > 0) return;
    const nowMinute = snap(tick * tickMinutes);
    if (typeof saved.dropped === "number") this.dropped = Math.max(this.dropped, saved.dropped);
    this.perTick = tickMinutes;
    const cutoff = snap(nowMinute - WINDOW_MINUTES);
    const name = (i: number): string | undefined => saved.people[i];
    const names = (list: readonly number[]): string[] => list.flatMap((i) => name(i) ?? []);
    this.resolution = saved.resolution;
    for (const e of saved.entries) {
      if (e.tick > tick) break;
      // What was already older than 24 hours at the reopened moment is history that left the window: it is not brought back as current.
      if (snap(e.minute) <= cutoff) { this.dropped = Math.max(this.dropped, snap(e.minute)); continue; }
      const lowIds = { 30: names(e.low[0]), 44: names(e.low[1]), 60: names(e.low[2]) };
      const ids = names(e.ids);
      this.entries.push({ tick: e.tick, minute: snap(e.minute), n: e.n, mood: e.mood, low: { 30: lowIds[30].length, 44: lowIds[44].length, 60: lowIds[60].length }, ids, lowIds });
      this.n += e.n;
      this.mood += e.mood;
      for (const t of HEALTH_THRESHOLDS) this.low[t] += lowIds[t].length;
      for (const id of ids) this.seen.set(id, snap(e.minute));
      for (const t of HEALTH_THRESHOLDS) for (const id of lowIds[t]) this.seenLow[t].set(id, snap(e.minute));
    }
    this.expire(nowMinute);
  }
}

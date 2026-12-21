// Real place readings for the V33 Measure instruments, taken from the live frames the clock already publishes.
// Queue: people at the door waiting to enter. Visits: arrivals seen while the session plays. Mood, energy and symptoms come from the
// vitals the frames carry (instrument-vitals.ts). Nothing is estimated.
import { foldReports, newReportState, type Filed, type PlaceStress, type SavedReports } from "./instrument-reports.ts";
import { PlaceWindow, UnreadTicks, type SavedWindow, type WindowView } from "./instrument-window.ts";
import { foldCases, newCaseState, undoCases, type PlaceCases } from "./instrument-cases.ts";
import { CASE_LEVELS, DEFAULT_OPTIONS, foldVitals, HEALTH_THRESHOLDS, MIN_GROUP, type CaseLevel, type HealthThreshold, type InstrumentOptions, type ReadingVitals } from "./instrument-vitals.ts";

/** The part of a live frame note a reading needs: where each person is, and who waits at a door. */
export interface ReadingAgent { id: string; place?: string; to?: string; moving: boolean; waiting?: boolean }
export interface ReadingFrame {
  tick: number; time: string; agents: readonly ReadingAgent[];
  /** What each person's vitals say, and whether this world moves money at all. Absent in worlds that publish none. */
  vitals?: Readonly<Record<string, ReadingVitals>>;
  /** Simulated minutes one tick stands for, so a window of hours is counted in ticks. */
  tickMinutes?: number;
}

export type InstrumentKind = "queue" | "visits" | "mood" | "energy" | "symptoms" | "spending" | "spread";
/** `weight` is the people an average was taken over, so places can be averaged together without bias. */
export interface Reading { tick: number; time: string; value: number; weight?: number }

export interface PlaceReadings {
  queue: Reading[];
  visitSeries: Reading[];
  /** Average mood and energy (0 to 100) of the people there, only while a group of at least MIN_GROUP is. */
  mood: Reading[];
  /** People at or below each energy threshold in the place, with `weight` the people there, read only for groups of MIN_GROUP or more. */
  low: Record<HealthThreshold, Reading[]>;
  /** Every eligible mood and energy reading of the last 24 simulated hours, kept apart from the capped chart series above. */
  window: WindowView;
  /** The people with vitals standing here at the last frame, for telling an empty place from a group too small to read. */
  present: { tick: number; people: number };
  /** New simulated cases, a running count by how many symptoms (1 or 2 and more), those first seen standing here and those first seen on the road after leaving here. */
  cases: Record<CaseLevel, Reading[]>;
  transitCases: Record<CaseLevel, Reading[]>;
  caseRun: PlaceCases;
  visits: number;
  /** Frames where people were there but too few to read an average without showing one person. */
  hidden: number;
  /** Each person who arrived here, with the tick of their first arrival: a replay counts only those by its tick. */
  people: Map<string, number>;
  /** Arrivals here as [tick, count], so the visits up to any tick are known. */
  visitLog: [number, number][];
  /** Simulated daily self-reports filed at this place, by day (instrument-reports.ts). */
  stress: PlaceStress;
}

/** The series an instrument draws. */
const addSeries = (a: readonly Reading[], b: readonly Reading[]): Reading[] => a.map((r, i) => ({ ...r, value: r.value + (b[i]?.tick === r.tick ? b[i]!.value : 0) }));
export const seriesOf = (place: PlaceReadings, kind: InstrumentKind, o: InstrumentOptions = DEFAULT_OPTIONS): Reading[] => {
  if (kind === "symptoms") return o.transit ? addSeries(place.cases[o.level], place.transitCases[o.level]) : place.cases[o.level];
  return ({ queue: place.queue, visits: place.visitSeries, mood: place.mood, energy: place.low[o.threshold], spending: [], spread: [] })[kind];
};

/** The newest readings kept per place: one session day at one reading a tick would be far more than a chart shows. */
export const READING_LIMIT = 720;
/** The window the sampling choice counts over: "Readings per 60 ticks". */
export const SAMPLE_WINDOW = 60;
export type Sampling = 1 | 5;

function emptyReadings(): PlaceReadings {
  return { queue: [], visitSeries: [], mood: [], low: { 30: [], 44: [], 60: [] }, window: new PlaceWindow(), present: { tick: -1, people: 0 }, cases: { 1: [], 2: [] }, transitCases: { 1: [], 2: [] }, caseRun: { place: { 1: 0, 2: 0 }, transit: { 1: 0, 2: 0 } }, visits: 0, hidden: 0, people: new Map(), visitLog: [], stress: [] };
}

function push(list: Reading[], reading: Reading): void {
  const last = list[list.length - 1];
  if (last && last.tick === reading.tick) {
    list[list.length - 1] = reading;
    return;
  }
  list.push(reading);
  if (list.length > READING_LIMIT) list.splice(0, list.length - READING_LIMIT);
}

/** The windows of every place with its tick length, as saved for a page that reopens. */
export interface SavedVisits { people: [string, number][]; log: [number, number][] }
export interface SavedSeries { mood: Reading[]; low: Record<HealthThreshold, Reading[]> }
export interface SavedWindows { tickMinutes: number; lastTick: number; /** Ticks no page ever read, as [first, last] runs, kept across every reopen until the run resets. */ unread?: [number, number][]; /** The first tick the saving page observed of the run, so a window that reaches back before it is flagged partial. */ firstTick?: number; places: Record<string, SavedWindow>; /** The mood and energy series, so a replay or a reopened page shows the readings it saved. */ series?: Record<string, SavedSeries>; /** Who arrived where, and when, so visits and visitors survive a reopen. */ visits?: Record<string, SavedVisits> }

function restoredWindow(windows: Map<string, PlaceWindow>, id: string, saved: SavedWindow, tick: number, tickMinutes: number): PlaceWindow {
  const window = windows.get(id) ?? new PlaceWindow();
  window.restore(saved, tick, tickMinutes);
  windows.set(id, window);
  return window;
}

/** Folds one frame at a time into per-place series; replays and restarts clear it. */
export class PlaceReadingStore {
  private places = new Map<string, PlaceReadings>();
  private windows = new Map<string, PlaceWindow>();
  private reportState = newReportState();
  private lastFiled: Filed[] = [];
  /** Changes whenever a report is filed or taken back, so a caller saves only then. */
  reportVersion = 0;
  /** The tick read before the newest one, for judging a repeat of the newest tick the way its first frame was judged. */
  private beforeTick = -1;
  private where = new Map<string, string | undefined>();
  private caseState = newCaseState();
  private lastTick = -1;
  private watched = new Set<string>();
  /** Ticks the clock jumped over, where nothing was measured. */
  skipped = 0;
  /** How many times the readings restarted (the clock went back), so a reader of other records can start over too. */
  resets = 0;
  /** The first tick read and how many different ticks were read since: what an arm observed, for comparing two arms. */
  firstTick = -1;
  frames = 0;
  /** Which ticks were read, so two arms with as many frames but different gaps are not taken for the same observation. */
  private readRanges: [number, number][] = [];
  /** Set when a reopened page took back saved readings: the run was observed from this tick, not from the reopened one. */
  private restoredFrom: number | undefined;
  /** Ticks no page read (a reopen without the readings of a stretch), shared with every place's window. */
  readonly unread = new UnreadTicks();
  /** The clock time of the first frame counted, which every count starts from. */
  since = "";
  /** Simulated minutes a tick stands for, once a frame says. */
  tickMinutes: number | undefined;

  /** Places to read on every frame, so a quiet place reads zero instead of nothing. */
  watch(ids: readonly string[]): void {
    this.watched = new Set(ids);
  }

  /** The people the frames carry now: the only people a Spread figure counts. */
  get tracked(): ReadonlySet<string> {
    return new Set(this.where.keys());
  }

  reset(): void {
    this.resets += 1;
    this.places.clear();
    this.windows.clear();
    this.where.clear();
    this.tickMinutes = undefined;
    this.caseState = newCaseState();
    this.reportState = newReportState();
    this.lastTick = -1;
    this.beforeTick = -1;
    this.skipped = 0;
    this.since = "";
    this.firstTick = -1;
    this.frames = 0;
    this.readRanges = [];
    this.restoredFrom = undefined;
    this.unread.clear();
  }

  ingest(frame: ReadingFrame): void {
    if (frame.tick < this.lastTick) this.reset();
    const waiting = new Map<string, number>();
    const arrivals = new Map<string, number>();
    const repeat = frame.tick === this.lastTick;
    const base = repeat ? this.beforeTick : this.lastTick;
    const gap = frame.tick - base;
    // A repeated tick refreshes the queue only. A jump ahead is not measured: people are placed again without being counted.
    const seeded = base >= 0 && gap === 1;
    if (!repeat && this.lastTick >= 0 && gap > 1) { this.skipped += gap - 1; this.unread.add(this.lastTick + 1, frame.tick - 1); }
    if (this.lastTick < 0) {
      this.since = frame.time;
      this.firstTick = this.restoredFrom ?? frame.tick;
      // A page that took nothing back read the run from here: every tick before is unread, for every place alike.
      if (this.restoredFrom === undefined && frame.tick > 0) this.unread.add(0, frame.tick - 1);
    }
    if (!repeat) this.frames += 1;
    const last = this.readRanges.at(-1);
    if (!repeat) { if (last && last[1] + 1 === frame.tick) last[1] = frame.tick; else this.readRanges.push([frame.tick, frame.tick]); }
    for (const agent of frame.agents) {
      if (agent.waiting && agent.to) waiting.set(agent.to, (waiting.get(agent.to) ?? 0) + 1);
      // The first frame only says who is already inside; an arrival is a change seen between frames.
      if (seeded && !repeat && agent.place && this.where.get(agent.id) !== agent.place) {
        arrivals.set(agent.place, (arrivals.get(agent.place) ?? 0) + 1);
        const there = this.read(agent.place);
        if (!there.people.has(agent.id)) there.people.set(agent.id, frame.tick);
      }
      this.where.set(agent.id, agent.place);
    }
    // A later frame of the same tick replaces the earlier one whole: take back its cases and reports, then count the final frame alone.
    if (frame.tick === this.lastTick) this.retract(frame.tick);
    const vitals = foldVitals(frame.agents, frame.vitals);
    const cases = foldCases(frame.agents, frame.vitals, this.caseState, seeded);
    this.lastFiled = foldReports(frame.agents, frame.vitals, this.reportState, frame.tick, frame.tickMinutes ?? this.tickMinutes, frame.time);
    for (const f of this.lastFiled) {
      this.reportVersion += 1;
      this.read(f.place).stress.push({ tick: f.tick, day: f.day, stress: f.stress, id: f.id });
    }
    if (frame.tickMinutes) this.tickMinutes = frame.tickMinutes;
    for (const id of new Set([...this.watched, ...this.places.keys(), ...waiting.keys(), ...arrivals.keys(), ...vitals.keys(), ...cases.keys()])) {
      const place = this.read(id);
      const came = arrivals.get(id) ?? 0;
      place.visits += came;
      if (came > 0) place.visitLog.push([frame.tick, came]);
      const here = vitals.get(id);
      place.present = { tick: frame.tick, people: here?.people ?? 0 };
      if (here && here.people >= MIN_GROUP) {
        const at = { tick: frame.tick, time: frame.time, weight: here.people };
        push(place.mood, { ...at, value: here.mood / here.people });
        for (const t of HEALTH_THRESHOLDS) push(place.low[t], { ...at, value: here.low[t].length });
        if (this.tickMinutes) this.windows.get(id)?.add(frame.tick, frame.tick * this.tickMinutes, here.people, here.mood, here.ids, here.low);
      } else {
        if (here) place.hidden += 1;
        // A later frame of the same tick with no group of two replaces the earlier one: nothing of it is kept.
        this.windows.get(id)?.clearTick(frame.tick);
        for (const series of [place.mood, ...HEALTH_THRESHOLDS.map((t) => place.low[t])]) if (series.at(-1)?.tick === frame.tick) series.pop();
      }
      const fresh = cases.get(id);
      const covered = (!!here && here.people >= MIN_GROUP) || !!fresh || place.cases[1].length > 0;
      for (const level of CASE_LEVELS) {
        if (fresh) { place.caseRun.place[level] += fresh.place[level]; place.caseRun.transit[level] += fresh.transit[level]; }
        // No point where no group of two was observed: that is missing coverage, not a measured zero.
        if (frame.vitals && covered) {
          push(place.cases[level], { tick: frame.tick, time: frame.time, value: place.caseRun.place[level] });
          push(place.transitCases[level], { tick: frame.tick, time: frame.time, value: place.caseRun.transit[level] });
        }
      }
      push(place.queue, { tick: frame.tick, time: frame.time, value: waiting.get(id) ?? 0 });
      push(place.visitSeries, { tick: frame.tick, time: frame.time, value: place.visits });
    }
    if (!repeat) this.beforeTick = this.lastTick;
    this.lastTick = Math.max(this.lastTick, frame.tick);
  }

  private retract(tick: number): void {
    for (const [id, fresh] of undoCases(this.caseState)) {
      const place = this.places.get(id);
      if (place) for (const level of CASE_LEVELS) { place.caseRun.place[level] -= fresh.place[level]; place.caseRun.transit[level] -= fresh.transit[level]; }
    }
    for (const place of this.places.values()) for (const level of CASE_LEVELS) for (const series of [place.cases[level], place.transitCases[level]]) if (series.at(-1)?.tick === tick) series.pop();
    for (const f of this.lastFiled) {
      const list = this.places.get(f.place)?.stress, at = list ? list.findIndex((r) => r.tick === f.tick && r.id === f.id) : -1;
      if (list && at >= 0) { list.splice(at, 1); this.reportVersion += 1; }
      if (f.prev === undefined) this.reportState.filed.delete(f.id); else this.reportState.filed.set(f.id, f.prev);
    }
    this.lastFiled = [];
  }

  /** The reports so far, for a page that reopens mid-run (the frames alone carry only the newest tick). */
  exportReports(): SavedReports | undefined {
    const reports = [...this.places].flatMap(([place, p]) => p.stress.map((r) => ({ ...r, place })));
    return this.reportState.offset === undefined || reports.length === 0 ? undefined : { offset: this.reportState.offset, lastTick: this.lastTick, filed: [...this.reportState.filed], reports };
  }

  /** Puts saved reports back, only into a store that has read nothing yet. The caller has checked they belong to this run. */
  importReports(saved: SavedReports): void {
    if (this.lastTick >= 0) return;
    this.reportState.offset = saved.offset;
    this.reportState.filed = new Map(saved.filed);
    for (const r of saved.reports) this.read(r.place).stress.push({ tick: r.tick, day: r.day, stress: r.stress, id: r.id });
  }

  /** The 24 hour windows so far, for a page that reopens mid-run; undefined while none holds a reading. */
  exportWindows(): SavedWindows | undefined {
    if (!this.tickMinutes) return undefined;
    const places: Record<string, SavedWindow> = {};
    for (const [id, w] of this.windows) { const saved = w.save(); if (saved.entries.length > 0) places[id] = saved; }
    const visits: Record<string, SavedVisits> = {};
    for (const [id, p] of this.places) if (p.visitLog.length > 0) visits[id] = { people: [...p.people], log: p.visitLog };
    const series: Record<string, SavedSeries> = {};
    for (const [id, p] of this.places) if (p.mood.length > 0) series[id] = { mood: p.mood, low: p.low };
    return Object.keys(places).length === 0 && Object.keys(visits).length === 0 && this.unread.intervals.length === 0 ? undefined : { tickMinutes: this.tickMinutes, lastTick: this.lastTick, firstTick: this.firstTick, unread: this.unread.intervals.map(([a, b]): [number, number] => [a, b]), places, visits, series };
  }

  /** Puts saved windows back up to `tick`, only into a store that has read nothing yet. The caller has checked they belong to this run. */
  importWindows(saved: SavedWindows, tick: number): void {
    if (this.lastTick >= 0) return;
    const from = saved.firstTick ?? Math.min(...Object.values(saved.places).flatMap((w) => w.entries.map((e) => e.tick)), tick);
    this.restoredFrom = from;
    for (const [a, b] of saved.unread ?? []) if (a <= tick) this.unread.add(a, Math.min(b, tick));
    if (saved.lastTick < tick) this.unread.add(saved.lastTick + 1, tick - 1);
    if (saved.unread === undefined) this.migrate(saved, from);
    this.tickMinutes = saved.tickMinutes;
    for (const [id, w] of Object.entries(saved.places)) this.read(id).window = restoredWindow(this.windows, id, w, tick, saved.tickMinutes);
    for (const [id, v] of Object.entries(saved.series ?? {})) {
      const place = this.read(id), upTo = (list: readonly Reading[]): Reading[] => list.filter((r) => r.tick <= tick);
      place.mood = upTo(v.mood);
      for (const t of HEALTH_THRESHOLDS) place.low[t] = upTo(v.low[t]);
    }
    for (const [id, v] of Object.entries(saved.visits ?? {})) {
      const place = this.read(id);
      place.visitLog = v.log.filter(([at]) => at <= tick);
      place.visits = place.visitLog.reduce((n, [, came]) => n + came, 0);
      place.people = new Map(v.people.filter(([, first]) => first <= tick));
    }
  }

  /**
   * Older saves know their holes only as where their page began and, per place, a minute their page had not read. Their
   * known missing history is kept: every tick before the page began, and the stretch from the place's last saved reading
   * to the reopened moment. Importing the same save again adds the same runs, so it is safe to repeat.
   */
  private migrate(saved: SavedWindows, from: number): void {
    if (from > 0) this.unread.add(0, from - 1);
    for (const w of Object.values(saved.places)) {
      if (typeof w.unreadEnd !== "number" || w.unreadEnd <= 0) continue;
      const last = w.entries.reduce((n, e) => Math.max(n, e.tick), from - 1);
      this.unread.add(last + 1, Math.round(w.unreadEnd / saved.tickMinutes) - 1);
    }
  }

  private read(id: string): PlaceReadings {
    let place = this.places.get(id);
    if (!place) {
      place = emptyReadings();
      const window = new PlaceWindow();
      window.unread = this.unread;
      place.window = window;
      this.windows.set(id, window);
      this.places.set(id, place);
    }
    return place;
  }

  of(id: string): PlaceReadings | undefined {
    return this.places.get(id);
  }

  /** The place with the most visits and queueing so far, for when no place is selected. */
  busiest(candidates: readonly string[]): string | undefined {
    let best: string | undefined;
    let score = -1;
    for (const id of candidates) {
      const place = this.places.get(id);
      const value = place ? place.visits + Math.max(0, ...place.queue.map((reading) => reading.value)) : 0;
      if (value > score) {
        best = id;
        score = value;
      }
    }
    return best;
  }

  /** The simulated minute of the last tick read (from the session start), once the tick length is known. */
  get minute(): number | undefined {
    return this.tickMinutes ? this.lastTick * this.tickMinutes : undefined;
  }

  /** Exactly which ticks were read, as runs of consecutive ticks [first, last]: lossless, and one run for a read with no gaps. */
  get observed(): readonly (readonly [number, number])[] {
    return this.readRanges.map(([a, b]): [number, number] => [a, b]);
  }

  get tick(): number {
    return this.lastTick;
  }
}

/**
 * The place as a timeline replay at `tick` saw it: every series cut at the tick, the 24 hour window as it stood, and the
 * visits and visitors as of the tick.
 */
export function placeAsOf(place: PlaceReadings | undefined, tick: number | undefined): PlaceReadings | undefined {
  if (!place || tick === undefined) return place;
  const cut = (list: readonly Reading[]): Reading[] => list.filter((r) => r.tick <= tick);
  const visitSeries = cut(place.visitSeries);
  return {
    ...place,
    queue: cut(place.queue), visitSeries, mood: cut(place.mood), low: { 30: cut(place.low[30]), 44: cut(place.low[44]), 60: cut(place.low[60]) },
    cases: { 1: cut(place.cases[1]), 2: cut(place.cases[2]) }, transitCases: { 1: cut(place.transitCases[1]), 2: cut(place.transitCases[2]) },
    visits: place.visitLog.reduce((n, [at, came]) => (at <= tick ? n + came : n), 0), people: new Map([...place.people].filter(([, first]) => first <= tick)), visitLog: place.visitLog.filter(([at]) => at <= tick), window: place.window.at(tick), stress: place.stress.filter((r) => r.tick <= tick),
  };
}

/** The newest readings inside the window, thinned to one in `sampling` ticks. */
export function sampledWindow(series: readonly Reading[], sampling: Sampling): Reading[] {
  const last = series[series.length - 1];
  if (!last) return [];
  const from = last.tick - SAMPLE_WINDOW + 1;
  return series.filter((reading) => reading.tick >= from && (sampling === 1 || (last.tick - reading.tick) % sampling === 0));
}

/** The chart points over the sampled window: x follows the tick, so ticks that were not measured show as a break. */
export function sparkPoints(readings: readonly Reading[], sampling: Sampling, width: number, height: number, pad = 2): { x: number; y: number; joined: boolean }[] {
  const last = readings[readings.length - 1];
  if (!last) return [];
  const first = last.tick - SAMPLE_WINDOW + 1;
  const values = readings.map((r) => r.value);
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo;
  let prev: number | undefined;
  return readings.map((r) => {
    const x = pad + ((r.tick - first) / (SAMPLE_WINDOW - 1)) * (width - pad * 2);
    const y = span === 0 ? height / 2 : pad + (1 - (r.value - lo) / span) * (height - pad * 2);
    const joined = prev !== undefined && r.tick - prev <= sampling;
    prev = r.tick;
    return { x, y, joined };
  });
}

export function sparkPathOf(readings: readonly Reading[], sampling: Sampling, width: number, height: number, pad = 2): string {
  return sparkPoints(readings, sampling, width, height, pad).map((p) => `${p.joined ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
}

/**
 * What a place's instrument reads now: null while nothing has been measured, else a real count, zero included. An average
 * (mood, energy) is read only while the group is there: when `now` is given and the last average is older, it reads nothing.
 */
export function readout(place: PlaceReadings | undefined, kind: InstrumentKind, now?: number, o: InstrumentOptions = DEFAULT_OPTIONS): { value: number; people: number; peak: number; of: number } | null {
  if (!place) return null;
  const series = seriesOf(place, kind, o);
  const last = series.at(-1);
  if (!last) return null;
  if (now !== undefined && (kind === "mood" || kind === "energy") && last.tick < now) return null;
  return { value: last.value, people: place.people.size, peak: Math.max(...series.map((r) => r.value)), of: last.weight ?? 0 };
}

/** The chart path for a series in a box, y up; a flat series sits on the middle line. */
export function sparkPath(values: readonly number[], width: number, height: number, pad = 2): string {
  if (values.length === 0) return "";
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  return values
    .map((value, i) => {
      const x = pad + i * step;
      const y = span === 0 ? height / 2 : pad + (1 - (value - lo) / span) * (height - pad * 2);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

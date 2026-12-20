// Real place readings for the V33 Measure instruments, taken from the live frames the clock already publishes.
// Queue: people at the door waiting to enter. Visits: arrivals seen while the session plays. Mood and health come from the
// vitals the frames carry (instrument-vitals.ts). Nothing is estimated.
import { foldVitals, HEALTH_THRESHOLDS, MIN_GROUP, type HealthThreshold, type ReadingVitals } from "./instrument-vitals.ts";

/** The part of a live frame note a reading needs: where each person is, and who waits at a door. */
export interface ReadingAgent { id: string; place?: string; to?: string; moving: boolean; waiting?: boolean }
export interface ReadingFrame {
  tick: number; time: string; agents: readonly ReadingAgent[];
  /** What each person's vitals say, and whether this world moves money at all. Absent in worlds that publish none. */
  vitals?: Readonly<Record<string, ReadingVitals>>;
  /** Simulated minutes one tick stands for, so a window of hours is counted in ticks. */
  tickMinutes?: number;
}

export type InstrumentKind = "queue" | "visits" | "mood" | "health";
/** `weight` is the people an average was taken over, so places can be averaged together without bias. */
export interface Reading { tick: number; time: string; value: number; weight?: number }

export interface PlaceReadings {
  queue: Reading[];
  visitSeries: Reading[];
  /** Average mood and energy (0 to 100) of the people there, only while a group of at least MIN_GROUP is. */
  mood: Reading[];
  health: Reading[];
  /** People at or below each energy threshold in the place, with `weight` the people there, read only for groups of MIN_GROUP or more. */
  low: Record<HealthThreshold, Reading[]>;
  /** Everyone ever seen at or below each threshold here: a person counts once however often. */
  lowPeople: Record<HealthThreshold, Set<string>>;
  /** Everyone whose mood was part of an average here. */
  sampled: Set<string>;
  visits: number;
  /** Frames where people were there but too few to read an average without showing one person. */
  hidden: number;
  people: Set<string>;
}

/** The series an instrument draws. */
export const seriesOf = (place: PlaceReadings, kind: InstrumentKind, threshold: HealthThreshold = 44): Reading[] =>
  ({ queue: place.queue, visits: place.visitSeries, mood: place.mood, health: place.low[threshold] })[kind];

/** The newest readings kept per place: one session day at one reading a tick would be far more than a chart shows. */
export const READING_LIMIT = 720;
/** The window the sampling choice counts over: "Readings per 60 ticks". */
export const SAMPLE_WINDOW = 60;
export type Sampling = 1 | 5;

function emptyReadings(): PlaceReadings {
  return { queue: [], visitSeries: [], mood: [], health: [], low: { 30: [], 44: [], 60: [] }, lowPeople: { 30: new Set(), 44: new Set(), 60: new Set() }, sampled: new Set(), visits: 0, hidden: 0, people: new Set() };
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

/** Folds one frame at a time into per-place series; replays and restarts clear it. */
export class PlaceReadingStore {
  private places = new Map<string, PlaceReadings>();
  private where = new Map<string, string | undefined>();
  private lastTick = -1;
  private watched = new Set<string>();
  /** Ticks the clock jumped over, where nothing was measured. */
  skipped = 0;
  /** The clock time of the first frame counted, which every count starts from. */
  since = "";
  /** Simulated minutes a tick stands for, once a frame says. */
  tickMinutes: number | undefined;

  /** Places to read on every frame, so a quiet place reads zero instead of nothing. */
  watch(ids: readonly string[]): void {
    this.watched = new Set(ids);
  }

  reset(): void {
    this.places.clear();
    this.where.clear();
    this.tickMinutes = undefined;
    this.lastTick = -1;
    this.skipped = 0;
    this.since = "";
  }

  ingest(frame: ReadingFrame): void {
    if (frame.tick < this.lastTick) this.reset();
    const waiting = new Map<string, number>();
    const arrivals = new Map<string, number>();
    const gap = frame.tick - this.lastTick;
    // A repeated tick refreshes the queue only. A jump ahead is not measured: people are placed again without being counted.
    const seeded = this.lastTick >= 0 && gap === 1;
    if (this.lastTick >= 0 && gap > 1) this.skipped += gap - 1;
    if (this.lastTick < 0) this.since = frame.time;
    for (const agent of frame.agents) {
      if (agent.waiting && agent.to) waiting.set(agent.to, (waiting.get(agent.to) ?? 0) + 1);
      // The first frame only says who is already inside; an arrival is a change seen between frames.
      if (seeded && agent.place && this.where.get(agent.id) !== agent.place) {
        arrivals.set(agent.place, (arrivals.get(agent.place) ?? 0) + 1);
        this.read(agent.place).people.add(agent.id);
      }
      this.where.set(agent.id, agent.place);
    }
    const vitals = foldVitals(frame.agents, frame.vitals);
    if (frame.tickMinutes) this.tickMinutes = frame.tickMinutes;
    for (const id of new Set([...this.watched, ...this.places.keys(), ...waiting.keys(), ...arrivals.keys(), ...vitals.keys()])) {
      const place = this.read(id);
      place.visits += arrivals.get(id) ?? 0;
      const here = vitals.get(id);
      if (here && here.people >= MIN_GROUP) {
        const at = { tick: frame.tick, time: frame.time, weight: here.people };
        push(place.mood, { ...at, value: here.mood / here.people });
        push(place.health, { ...at, value: here.energy / here.people });
        for (const t of HEALTH_THRESHOLDS) {
          push(place.low[t], { ...at, value: here.low[t].length });
          for (const person of here.low[t]) place.lowPeople[t].add(person);
        }
        for (const agent of frame.agents) if (agent.place === id && frame.vitals?.[agent.id]) place.sampled.add(agent.id);
      } else if (here) place.hidden += 1;
      push(place.queue, { tick: frame.tick, time: frame.time, value: waiting.get(id) ?? 0 });
      push(place.visitSeries, { tick: frame.tick, time: frame.time, value: place.visits });
    }
    this.lastTick = Math.max(this.lastTick, frame.tick);
  }

  private read(id: string): PlaceReadings {
    let place = this.places.get(id);
    if (!place) {
      place = emptyReadings();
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

  get tick(): number {
    return this.lastTick;
  }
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
 * (mood, health) is read only while the group is there: when `now` is given and the last average is older, it reads nothing.
 */
export function readout(place: PlaceReadings | undefined, kind: InstrumentKind, now?: number, threshold: HealthThreshold = 44): { value: number; people: number; peak: number; of: number } | null {
  if (!place) return null;
  const series = seriesOf(place, kind, threshold);
  const last = series.at(-1);
  if (!last) return null;
  if (now !== undefined && (kind === "mood" || kind === "health") && last.tick < now) return null;
  return { value: last.value, people: kind === "health" ? place.lowPeople[threshold].size : kind === "mood" ? place.sampled.size : place.people.size, peak: Math.max(...series.map((r) => r.value)), of: last.weight ?? 0 };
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

/**
 * The average over the last `hours` of simulated time that the readings still cover, weighted by the people each reading
 * averaged over: `samples` is the person-readings it divides by and `ticks` the readings it spans. Null with no readings or
 * no known tick length, which is not an average of zero.
 */
export function windowAverage(series: readonly Reading[], tickMinutes: number | undefined, hours = 24): { value: number; samples: number; ticks: number } | null {
  const last = series.at(-1);
  if (!last || !tickMinutes) return null;
  const from = last.tick - (hours * 60) / tickMinutes;
  const inside = series.filter((r) => r.tick > from);
  const samples = inside.reduce((n, r) => n + (r.weight ?? 1), 0);
  return { value: inside.reduce((n, r) => n + r.value * (r.weight ?? 1), 0) / samples, samples, ticks: inside.length };
}

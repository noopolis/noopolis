// 24-hour trend history collector for Timeline Variant 1C: records fidelity spans, events, weather,
// people moving by mode, and active vehicles across live stepping and coarse time jumps.
import { incidentMinute } from "../shared/index.ts";
import type { LiveFidelity, LiveFrame, SessionInput, SimEvent } from "../../simulation/live/index.ts";
import {
  BUCKET_MINUTES,
  bucketKeyOf,
  classifyPeopleCounts,
  classifyVehicleCounts,
  DAY_MINUTES,
  weatherPointOf,
  wrapMinute,
  type PeopleModeCounts,
  type TimelineWeatherPoint,
  type VehicleCounts,
} from "./timeline-metrics.ts";

export {
  BUCKET_COUNT,
  BUCKET_MINUTES,
  classifyPeopleCounts,
  classifyVehicleCounts,
  DAY_MINUTES,
  estimateJumpSeconds,
  formatTimeAt,
  weatherLabelAt,
  type PeopleModeCounts,
  type TimelineWeatherPoint,
  type VehicleCounts,
} from "./timeline-metrics.ts";

export interface TimelineBucket {
  minute: number;
  absMinute?: number | undefined;
  tick: number;
  fidelity: LiveFidelity;
  weather?: TimelineWeatherPoint | undefined;
  people: PeopleModeCounts;
  vehicles: VehicleCounts;
}

export interface FidelitySpan {
  fromMinute: number;
  toMinute: number;
  level: LiveFidelity;
}

export interface TimelineEventMark {
  id: string;
  minute: number;
  absMinute?: number | undefined;
  tick: number;
  kind: "world" | "agent";
  title: string;
  detail: string;
}

export interface TimelineCutoff {
  absMinute: number;
  tick?: number | undefined;
}

export interface TimelineSnapshot {
  readonly version: number;
  readonly startMinute: number;
  readonly currentMinute: number;
  readonly currentAbsMinute?: number | undefined;
  readonly currentTick?: number | undefined;
  readonly horizonMinute: number;
  /** The day the session is on, from 1: past the first, the scale holds the last 24 hours and nothing ahead. */
  readonly day: number;
  readonly currentFidelity: LiveFidelity;
  readonly hasWeather: boolean;
  readonly hasProfileSplit: boolean;
  readonly buckets: readonly TimelineBucket[];
  readonly spans: readonly FidelitySpan[];
  readonly events: readonly TimelineEventMark[];
}

function distillEvents(
  events: readonly SimEvent[],
  minute: number,
  absMinute: number,
  tick: number,
  input: SessionInput | undefined,
  prevRain: boolean,
  nextRain: boolean,
): TimelineEventMark[] {
  const out: TimelineEventMark[] = [];
  if (!prevRain && nextRain) {
    out.push({ id: `rain-on-${tick}`, minute, absMinute, tick, kind: "world", title: "Rain starts", detail: "Wet streets and heavier transit demand" });
  } else if (prevRain && !nextRain) {
    out.push({ id: `rain-off-${tick}`, minute, absMinute, tick, kind: "world", title: "Rain clears", detail: "Conditions drying across streets" });
  }
  let encounterCount = 0;
  let delayCount = 0;
  let encounterSpot = "";
  // A rule that only sent someone on their daily trip is routine, not news: its departure names it as the cause.
  const departures = new Set(events.filter((e) => e.kind === "presence.left").flatMap((e) => e.cause_event_ids ?? []));
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.kind === "road.accident") {
      const at = e.payload.tick ?? tick, when = incidentMinute(e.payload.value);
      const near = absMinute - (tick - at) * (input?.minutesPerTick ?? 0);
      const instant = when === undefined ? near : when + DAY_MINUTES * Math.round((near - when) / DAY_MINUTES);
      out.push({ id: e.event_id ?? "accident-" + at, minute: when ?? minute, absMinute: instant, tick: at, kind: "world",
        title: e.payload.content || "Traffic accident", detail: "Emergency services responding" });
    } else if (e.kind === "navigation.closed" || e.kind === "navigation.opened") {
      const road = (e.target && input?.settings.roadLabels?.[e.target]) || e.target || "Street section";
      out.push({
        id: e.event_id ?? `${e.kind}-${tick}-${i}`,
        minute,
        absMinute,
        tick,
        kind: "world",
        title: `${road} ${e.kind === "navigation.closed" ? "closed" : "reopened"}`,
        detail: e.kind === "navigation.closed" ? "Movers rerouting around closure" : "Normal street flow restored",
      });
    } else if (e.kind === "encounter.delayed" || e.kind === "encounter.met" || e.kind === "encounter.talked") {
      encounterCount++;
      if (e.kind === "encounter.delayed") delayCount++;
      if (!encounterSpot && e.target) encounterSpot = e.target;
    } else if (e.kind === "rule.fired" && !(e.event_id && departures.has(e.event_id))) {
      const rule = (e.actor ?? "World rule").replaceAll("_", " ");
      out.push({
        id: e.event_id ?? `rule-${tick}-${i}`,
        minute,
        absMinute,
        tick,
        kind: "world",
        title: rule,
        detail: e.target ? `Applied to ${e.target}` : "World rule triggered",
      });
    } else if (e.kind === "world.message" || e.kind === "world.dm") {
      const text = String(e.payload.content ?? e.payload.value ?? "").slice(0, 64);
      if (text) {
        out.push({
          id: e.event_id ?? `msg-${tick}-${i}`,
          minute,
          absMinute,
          tick,
          kind: "agent",
          title: e.actor && e.actor !== "@world" ? e.actor : "World notice",
          detail: text,
        });
      }
    }
  }
  if (encounterCount > 0) {
    out.push({
      id: `enc-${tick}`,
      minute,
      absMinute,
      tick,
      kind: delayCount > 0 ? "world" : "agent",
      title: delayCount > 0 ? plural(delayCount, "delay") + " on the way" : plural(encounterCount, "meeting"),
      detail: (delayCount > 0 ? "People held up on their way" : "People crossing paths") +
        (input?.settings.roadLabels?.[encounterSpot] ? " around " + input.settings.roadLabels[encounterSpot] : ""),
    });
  }
  return out;
}

const plural = (n: number, word: string): string => n + " " + word + (n === 1 ? "" : "s");

const MAX_EVENTS = 120;

export class TimelineHistory {
  private readonly byKey = new Map<number, TimelineBucket>();
  private spansList: FidelitySpan[] = [];
  private eventsList: TimelineEventMark[] = [];
  private startMin = 0;
  private curMin = 0;
  private curAbsMin = 0;
  private maxMin = 0;
  private curFid: LiveFidelity = "full";
  private lastTick = -1;
  private lastLoop = -1;
  private lastRain = false;
  private day = 1;
  private hasWeatherSeen = false;
  private hasProfileSeen = false;
  private rev = 0;

  reset(startMinute = 0): void {
    this.byKey.clear();
    this.spansList = [];
    this.eventsList = [];
    this.startMin = wrapMinute(startMinute);
    this.curMin = this.startMin;
    this.curAbsMin = this.startMin;
    this.maxMin = this.startMin;
    this.curFid = "full";
    this.lastTick = -1;
    this.lastLoop = -1;
    this.lastRain = false;
    this.day = 1;
    this.hasWeatherSeen = false;
    this.hasProfileSeen = false;
    this.rev++;
  }

  restore(snapshot: TimelineSnapshot, tick: number, loop: number): void {
    this.reset(snapshot.startMinute);
    for (const bucket of snapshot.buckets) this.byKey.set(bucketKeyOf(bucket.minute), bucket);
    this.spansList = snapshot.spans.map((span) => ({ ...span }));
    this.eventsList = [...snapshot.events];
    this.curMin = snapshot.currentMinute;
    this.curAbsMin = snapshot.currentAbsMinute ?? ((snapshot.day - 1) * DAY_MINUTES + wrapMinute(snapshot.currentMinute));
    this.maxMin = snapshot.horizonMinute;
    this.curFid = snapshot.currentFidelity;
    this.day = snapshot.day;
    this.lastTick = snapshot.currentTick ?? tick;
    this.lastLoop = loop;
    this.lastRain = (this.byKey.get(bucketKeyOf(this.curMin))?.weather?.rain ?? 0) >= 0.25;
    this.hasWeatherSeen = snapshot.hasWeather;
    this.hasProfileSeen = snapshot.hasProfileSplit;
    this.rev = snapshot.version;
  }

  record(
    frame: LiveFrame,
    minute: number | undefined,
    events: readonly SimEvent[],
    input: SessionInput | undefined,
    overrideFidelity?: LiveFidelity,
  ): TimelineSnapshot {
    const resolvedMinute = minute !== undefined && Number.isFinite(minute)
      ? wrapMinute(minute)
      : wrapMinute((input?.settings.startMinute ?? this.startMin) + frame.tick * (input?.minutesPerTick ?? 1));

    if (this.lastTick >= 0 && (frame.tick < this.lastTick || frame.loop !== this.lastLoop)) {
      this.reset(input?.settings.startMinute ?? resolvedMinute);
    }
    if (this.lastTick < 0) {
      this.startMin = wrapMinute(input?.settings.startMinute ?? resolvedMinute);
      this.maxMin = resolvedMinute;
    }

    const tickAbsMinute = (input?.settings.startMinute ?? this.startMin) + frame.tick * (input?.minutesPerTick ?? 1);
    const resolvedAbsMinute = minute !== undefined && Number.isFinite(minute)
      ? Math.round((tickAbsMinute - resolvedMinute) / DAY_MINUTES) * DAY_MINUTES + resolvedMinute
      : tickAbsMinute;

    // A session that runs on past midnight starts the next day: the hours behind the clock are yesterday's.
    const day = Math.max(1, Math.floor(resolvedAbsMinute / DAY_MINUTES) + 1);
    if (day > this.day) {
      this.day = day;
      this.spansList = [];
      this.maxMin = DAY_MINUTES;
    }

    const fidelity: LiveFidelity = overrideFidelity ?? frame.fidelity ?? (frame.seeking ? "coarse" : "full");
    const weather = weatherPointOf(frame.weather, frame.daylight?.phase);
    const people = classifyPeopleCounts(frame);
    const vehicles = classifyVehicleCounts(frame);
    if (weather) this.hasWeatherSeen = true;
    if (people.hasProfileSplit) this.hasProfileSeen = true;

    const bucket: TimelineBucket = {
      minute: resolvedMinute,
      absMinute: resolvedAbsMinute,
      tick: frame.tick,
      fidelity,
      ...(weather ? { weather } : {}),
      people,
      vehicles,
    };
    this.byKey.set(bucketKeyOf(resolvedMinute), bucket);
    this.pushSpan(resolvedMinute, fidelity);

    const rainNow = (weather?.rain ?? 0) >= 0.25;
    const distilled = distillEvents(events, resolvedMinute, resolvedAbsMinute, frame.tick, input, this.lastRain, rainNow);
    if (distilled.length > 0) {
      for (const mark of distilled) {
        const dup = this.eventsList.find((item) =>
          item.title === mark.title && Math.abs((item.absMinute ?? item.minute) - (mark.absMinute ?? mark.minute)) < 4);
        if (!dup) this.eventsList.push(mark);
      }
      if (this.eventsList.length > MAX_EVENTS) this.eventsList = this.eventsList.slice(-MAX_EVENTS);
    }

    this.lastRain = rainNow;
    this.lastTick = frame.tick;
    this.lastLoop = frame.loop;
    this.curMin = resolvedMinute;
    this.curAbsMin = resolvedAbsMinute;
    this.curFid = fidelity;
    if (resolvedMinute >= this.maxMin || this.byKey.size === 1) this.maxMin = resolvedMinute;
    this.rev++;
    return this.snapshot();
  }

  private pushSpan(minute: number, level: LiveFidelity): void {
    const tail = this.spansList.at(-1);
    if (!tail) {
      this.spansList.push({ fromMinute: minute, toMinute: Math.min(DAY_MINUTES, minute + BUCKET_MINUTES), level });
      return;
    }
    if (minute < tail.fromMinute) return;
    if (tail.level === level) {
      tail.toMinute = Math.max(tail.toMinute, minute);
    } else {
      tail.toMinute = Math.max(tail.toMinute, minute);
      this.spansList.push({ fromMinute: minute, toMinute: Math.min(DAY_MINUTES, minute + BUCKET_MINUTES), level });
    }
  }

  snapshot(): TimelineSnapshot {
    const buckets = [...this.byKey.values()].sort((a, b) => a.minute - b.minute);
    return {
      version: this.rev,
      startMinute: this.startMin,
      currentMinute: this.curMin,
      currentAbsMinute: this.curAbsMin,
      ...(this.lastTick >= 0 ? { currentTick: this.lastTick } : {}),
      horizonMinute: this.maxMin,
      day: this.day,
      currentFidelity: this.curFid,
      hasWeather: this.hasWeatherSeen,
      hasProfileSplit: this.hasProfileSeen,
      buckets,
      spans: this.spansList.map((s) => ({ ...s })),
      events: [...this.eventsList],
    };
  }
}

export function absoluteMinuteForDisplay(snapshot: TimelineSnapshot, minute: number): number {
  const wrapped = wrapMinute(minute);
  const currentAbs = snapshot.currentAbsMinute ?? ((snapshot.day - 1) * DAY_MINUTES + wrapMinute(snapshot.currentMinute));
  if (snapshot.day <= 1) return wrapped;
  const dayStart = Math.floor(currentAbs / DAY_MINUTES) * DAY_MINUTES;
  const sameDay = dayStart + wrapped;
  return sameDay <= currentAbs + 1e-6 ? sameDay : sameDay - DAY_MINUTES;
}

export function eventAbsMinute(snapshot: TimelineSnapshot, ev: TimelineEventMark): number {
  return ev.absMinute ?? absoluteMinuteForDisplay(snapshot, ev.minute);
}

export function dayAtAbsMinute(absMinute: number): number {
  return Math.max(1, Math.floor(absMinute / DAY_MINUTES) + 1);
}

export function isEventFuture(
  snapshot: TimelineSnapshot,
  ev: TimelineEventMark,
  replayMinute?: number,
  cutoff?: TimelineCutoff,
): boolean {
  if (cutoff?.tick !== undefined && ev.tick > cutoff.tick) return true;
  const cutoffAbs = cutoff?.absMinute
    ?? (replayMinute !== undefined ? absoluteMinuteForDisplay(snapshot, replayMinute) : undefined);
  if (cutoffAbs !== undefined) return eventAbsMinute(snapshot, ev) > cutoffAbs + 1e-6;
  return snapshot.day <= 1 && ev.minute > snapshot.horizonMinute;
}

export function fidelityAtMinute(snapshot: TimelineSnapshot, minute: number): LiveFidelity {
  const wrapped = wrapMinute(minute);
  for (let i = snapshot.spans.length - 1; i >= 0; i--) {
    const span = snapshot.spans[i]!;
    if (wrapped >= span.fromMinute && wrapped < span.toMinute) return span.level;
  }
  return bucketAtMinute(snapshot, wrapped)?.fidelity ?? snapshot.currentFidelity;
}

export function bucketAtMinute(snapshot: TimelineSnapshot, minute: number): TimelineBucket | undefined {
  if (!snapshot.buckets.length) return undefined;
  let best = snapshot.buckets[0]!;
  let bestDist = Math.abs(best.minute - minute);
  for (const item of snapshot.buckets) {
    const dist = Math.abs(item.minute - minute);
    if (dist < bestDist) { best = item; bestDist = dist; }
  }
  return best;
}

export function nearestEventAt(
  snapshot: TimelineSnapshot,
  minute: number,
  maxMinute?: number,
  cutoff?: TimelineCutoff,
): TimelineEventMark | undefined {
  const displayAbs = cutoff !== undefined && maxMinute !== undefined && Math.abs(wrapMinute(minute) - wrapMinute(maxMinute)) < 1e-6
    ? cutoff.absMinute
    : absoluteMinuteForDisplay(snapshot, minute);
  let best: TimelineEventMark | undefined;
  let bestDist = Infinity;
  for (const ev of snapshot.events) {
    if ((maxMinute !== undefined || cutoff !== undefined) && isEventFuture(snapshot, ev, maxMinute, cutoff)) continue;
    const dist = Math.abs(eventAbsMinute(snapshot, ev) - displayAbs);
    if (dist < bestDist) { best = ev; bestDist = dist; }
  }
  return best;
}

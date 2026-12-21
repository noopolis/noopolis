// The weather office's log of the run, from the live sky events the playback sends (shared/live-sky.ts): for each
// quarter-hour mark of each run day, the latest frame at or before it (the 10:45 mark keeps the 10:45:00 frame, never
// 10:45:05, so nothing after a mark is read), the reading taken when the light rose past half (sunrise) and the minute
// it fell below half again (dusk). Clock minutes are kept to the second. Marks the clock jumped over keep an older
// frame, with its own time: a forecast that needs a fresher one says so.
// The office issues each report once, on the first frame at or after its time (11:00, noon) that the clock reaches
// from before it, and keeps what it had then: the readings so far and the sunrise reading. Later frames and light seen
// later never change an issued report. A light crossing counts only between frames at most a quarter apart.
// Each issue has an id for the run (its kind, day and the tick of the frame that issued it), so two issues with the
// same text stay apart and a page opened again names the same issue.
// Everything is kept with the tick that brought it. Sky events come only from the live run, which never goes back but
// to start over, so a frame earlier than the newest drops all the log learned after it (a reset, or a reload resuming
// a little before its last frame, which then issues the same reports with the same ids again). A timeline replay
// reads the log as of the tick it shows (`asOf`), so a 10:58 replay has no 11:00 report.
import { fromRunWeather, type RunWeather, type WeatherObservation } from "@noopolis/model";

/** What the office had when it issued a report: its id for the run, the tick and clock time of the frame that issued it,
 *  the day's readings so far and the sunrise reading. */
export interface Issued { id: string; tick: number; at: number; readings: WeatherObservation[]; sunrise?: WeatherObservation }
export interface LoggedDay {
  day: number; readings: WeatherObservation[]; sunrise?: number; sunriseReading?: WeatherObservation; dusk?: number;
  /** The 11:00 bulletin's and the noon announcement's issue, once the clock reached them from before. */
  bulletin?: Issued; announcement?: Issued;
}

/** When the office issues each report: the bulletin at 11:00, the announcement at noon. */
export const ISSUE_TIMES = { bulletin: 11 * 60, announcement: 12 * 60 } as const;
/** The longest gap between two light readings that may still place a sunrise or dusk between them. */
const LIGHT_GAP = 15;
export interface SkyNote { projectId: string; tick: number; day: number; minute: number; weather: RunWeather; light?: number }
/** A clock position: the run day, its minute and the tick of the frame. */
export interface LogMoment { day: number; minute: number; tick: number }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A live sky event read as a note, or null when it is not one. */
export function skyNote(detail: unknown): SkyNote | null {
  if (!isRecord(detail) || typeof detail.projectId !== "string" || !finite(detail.tick) || !isRecord(detail.moment) || !isRecord(detail.weather)) return null;
  const { day, minute } = detail.moment, w = detail.weather;
  if (!finite(day) || !finite(minute) || !finite(w.cloud) || !finite(w.wind) || !finite(w.direction) || !finite(w.rain)) return null;
  const weather: RunWeather = { cloud: w.cloud, wind: w.wind, direction: w.direction, rain: w.rain,
    ...(finite(w.humidity) && { humidity: w.humidity }), ...(finite(w.temperature) && { temperature: w.temperature }), ...(finite(w.precip) && { precip: w.precip }) };
  return { projectId: detail.projectId, tick: detail.tick, day, minute, weather, ...(finite(detail.light) && { light: detail.light }) };
}

/** A clock minute to the second: frames carry minutes like 644.9999 for 10:45:00. */
const toSecond = (minute: number): number => Math.round(minute * 60) / 60;

/** A reading and the tick of the frame it came from. */
export interface Held { reading: WeatherObservation; tick: number }
export interface DayLight { last?: { minute: number; light: number; tick: number }; sunrise?: Held; dusk?: { minute: number; tick: number } }
export interface DayIssues { bulletin?: Issued; announcement?: Issued }
/** Everything the log holds, as plain data (forecast-log-store.ts saves it). */
export interface LogState {
  days: Map<number, Map<number, Held>>; light: Map<number, DayLight>; issues: Map<number, DayIssues>;
  now: LogMoment | null; first: LogMoment | null; events: number;
}
export const emptyLogState = (): LogState => ({ days: new Map(), light: new Map(), issues: new Map(), now: null, first: null, events: 0 });

export class ForecastLog {
  /** The newest tick this view reads, or undefined for all of it. */
  private readonly limit: number | undefined;
  private readonly shown: LogMoment | undefined;

  readonly state: LogState;

  constructor(state: LogState = emptyLogState(), at?: LogMoment) {
    this.state = state;
    this.limit = at?.tick;
    this.shown = at;
  }

  /** The log as it stood at a shown tick: what a timeline replay of that moment may read. */
  asOf(at: LogMoment | undefined): ForecastLog {
    return at && this.state.now && at.tick < this.state.now.tick ? new ForecastLog(this.state, at) : this;
  }

  private seen = (tick: number): boolean => this.limit === undefined || tick <= this.limit;

  /** The clock's latest day and minute. */
  get now(): LogMoment | null {
    return this.shown ?? this.state.now;
  }

  /** The clock's earliest day and minute seen: where the run began. */
  get first(): LogMoment | null {
    const first = this.state.first;
    return first && this.seen(first.tick) ? first : null;
  }

  ingest(note: Pick<SkyNote, "tick" | "day" | "minute" | "weather" | "light">): void {
    const s = this.state, { tick } = note, minute = toSecond(note.minute), reading = fromRunWeather(note.day, minute, note.weather);
    if (s.now && tick < s.now.tick) this.rewind(tick);
    // The mark this frame stands for: the next quarter at or after it.
    const mark = Math.ceil(minute / 15) * 15;
    const day = s.days.get(note.day) ?? new Map<number, Held>();
    const held = day.get(mark);
    if (!held || held.reading.minute <= minute) day.set(mark, { reading, tick });
    s.days.set(note.day, day);
    if (note.light !== undefined) {
      const light = s.light.get(note.day) ?? {};
      if (light.last && light.last.minute < minute && minute - light.last.minute <= LIGHT_GAP) {
        if (!light.sunrise && light.last.light < 0.5 && note.light >= 0.5) light.sunrise = { reading, tick };
        if (!light.dusk && minute > 720 && light.last.light >= 0.5 && note.light < 0.5) light.dusk = { minute, tick };
      }
      if (!light.last || light.last.minute < minute) light.last = { minute, light: note.light, tick };
      s.light.set(note.day, light);
    }
    const before = s.now;
    if (before && (before.day < note.day || before.minute < minute)) this.issue(note.day, minute, tick, before);
    if (!s.first) s.first = { day: note.day, minute, tick };
    if (!s.now || note.day > s.now.day || (note.day === s.now.day && minute > s.now.minute)) s.now = { day: note.day, minute, tick };
  }

  // Drops all the log learned from frames after `tick`: the run went back to it.
  private rewind(tick: number): void {
    const s = this.state;
    for (const [d, marks] of s.days) {
      for (const [mark, held] of marks) if (held.tick >= tick) marks.delete(mark);
      if (!marks.size) s.days.delete(d);
    }
    for (const [d, light] of s.light) {
      if (light.last && light.last.tick >= tick) delete light.last;
      if (light.sunrise && light.sunrise.tick >= tick) delete light.sunrise;
      if (light.dusk && light.dusk.tick >= tick) delete light.dusk;
      if (!light.last && !light.sunrise && !light.dusk) s.light.delete(d);
    }
    for (const [d, issues] of s.issues) {
      for (const kind of ["bulletin", "announcement"] as const) if (issues[kind] && (issues[kind]?.tick ?? 0) >= tick) delete issues[kind];
      if (!issues.bulletin && !issues.announcement) s.issues.delete(d);
    }
    const latest = [...s.days.values()].flatMap((marks) => [...marks.values()]).reduce<Held | null>((a, b) => (!a || b.tick > a.tick ? b : a), null);
    s.now = latest ? { day: latest.reading.day, minute: latest.reading.minute, tick: latest.tick } : null;
    if (s.first && s.first.tick >= tick) s.first = null;
    s.events++;
  }

  // Issues the day's reports this frame reaches from before their time, with what the log holds now.
  private issue(day: number, minute: number, tick: number, before: { day: number; minute: number }): void {
    const s = this.state, issues = s.issues.get(day) ?? {};
    for (const kind of ["bulletin", "announcement"] as const) {
      const at = ISSUE_TIMES[kind];
      if (issues[kind] || minute < at || (before.day === day && before.minute >= at)) continue;
      const sunrise = s.light.get(day)?.sunrise?.reading;
      issues[kind] = { id: `${kind}-d${day}-t${tick}`, tick, at: minute, readings: this.readings(day), ...(sunrise && { sunrise }) };
      s.events++;
    }
    s.issues.set(day, issues);
  }

  private readings(day: number): WeatherObservation[] {
    return [...(this.state.days.get(day)?.values() ?? [])].filter((h) => this.seen(h.tick)).map((h) => h.reading).sort((a, b) => a.minute - b.minute);
  }

  /** One run day's readings in time order, with sunrise (and the reading taken then) and dusk once the light crossed half. */
  day(day: number): LoggedDay {
    const light = this.state.light.get(day), issues = this.state.issues.get(day);
    const sunrise = light?.sunrise && this.seen(light.sunrise.tick) ? light.sunrise.reading : undefined;
    const dusk = light?.dusk && this.seen(light.dusk.tick) ? light.dusk.minute : undefined;
    const bulletin = issues?.bulletin && this.seen(issues.bulletin.tick) ? issues.bulletin : undefined;
    const announcement = issues?.announcement && this.seen(issues.announcement.tick) ? issues.announcement : undefined;
    return { day, readings: this.readings(day), ...(sunrise && { sunrise: sunrise.minute, sunriseReading: sunrise }),
      ...(dusk !== undefined && { dusk }), ...(bulletin && { bulletin }), ...(announcement && { announcement }) };
  }

  get size(): number {
    let n = 0;
    for (const day of this.state.days.values()) for (const held of day.values()) if (this.seen(held.tick)) n++;
    return n;
  }

  /** Changes whenever a reading is added, a report is issued or the run goes back. */
  get version(): number {
    return this.size + this.state.events;
  }
}

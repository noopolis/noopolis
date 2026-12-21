// A finished run as the browser replays it: the residents, Simfile's recorded motion track (where each resident stood
// in each tick, in section units) and the rumor events. The batch writes it from a Simfile run folder; the browser only
// reads it and never simulates. `replayAt` answers what the cutaway shows at any moment.
import { rumorClock, type RumorConfig } from "./config.ts";
import type { TickedRumorEvent } from "./run.ts";
import type { RumorEventKind } from "./world.ts";

export interface RumorReplayResident { readonly id: string; readonly name: string; readonly flat: string; readonly chat: boolean }

export interface RumorReplay {
  readonly format: "noopolis.lockdown-rumor-replay.v1";
  readonly condition: { readonly k: RumorConfig["k"]; readonly chat: string };
  readonly seed: string;
  readonly warning?: string;
  readonly eventSha256: string;
  readonly ticks: number;
  readonly stock: number;
  readonly residents: readonly RumorReplayResident[];
  readonly bounds: { readonly min: readonly [number, number]; readonly max: readonly [number, number] };
  /** Per tick, x0, y0, x1, y1, ... for every resident in order: where they stood during that tick. */
  readonly frames: readonly (readonly number[])[];
  /** Every event but the moves, which the frames already hold. */
  readonly events: readonly TickedRumorEvent[];
}

/** 0 never heard it, 1 heard it but not yet repeating, 2 repeating it, 3 stopped repeating it. */
export type RumorMindState = 0 | 1 | 2 | 3;

export interface RumorReplayIndex {
  readonly replay: RumorReplay;
  readonly people: number;
  readonly firstHeard: readonly number[];
  readonly adopted: readonly number[];
  readonly stopped: readonly number[];
  /** Event positions by tick: events of tick t are `events[start[t]] .. events[start[t + 1] - 1]`. */
  readonly start: readonly number[];
}

export interface RumorReplayMoment {
  readonly clock: string;
  readonly states: readonly RumorMindState[];
  readonly heard: number;
  readonly repeating: number;
  readonly stock: number;
  readonly shelvesEmpty: boolean;
  /** Exposures, chat posts and adoptions of the last `trail` ticks, newest last, with their age in ticks. */
  readonly recent: readonly { readonly event: TickedRumorEvent; readonly age: number }[];
  /** The narrator's line: the latest adoption or shelf event, from the log, no model. */
  readonly caption: string;
}

const NEVER = Number.MAX_SAFE_INTEGER;
const PLACE_WORDS: Readonly<Record<string, string>> = {
  "stair-a": "on stair A", "stair-b": "on stair B", courtyard: "in the courtyard", line: "in the Dia queue",
  home: "at the table", chat: "in the building chat",
};

/** Builds the lookups `replayAt` needs, once per replay. */
export function indexRumorReplay(replay: RumorReplay): RumorReplayIndex {
  const people = replay.residents.length, at = new Map(replay.residents.map((r, i) => [r.id, i]));
  const firstHeard = new Array<number>(people).fill(NEVER), adopted = new Array<number>(people).fill(NEVER);
  const stopped = new Array<number>(people).fill(NEVER), start = new Array<number>(replay.ticks + 1).fill(replay.events.length);
  replay.events.forEach((e, n) => {
    for (let t = e.tick; t >= 0 && (start[t] ?? 0) > n; t--) start[t] = n;
    const who = at.get(e.target);
    if (who === undefined) return;
    if (e.kind === "rumor.plant") { firstHeard[who] = 0; adopted[who] = -1; }
    if (e.kind === "rumor.exposure") firstHeard[who] = Math.min(firstHeard[who] ?? NEVER, e.tick);
    if (e.kind === "rumor.adopt") adopted[who] = e.tick;
    if (e.kind === "rumor.stop") stopped[who] = e.tick;
  });
  return { replay, people, firstHeard, adopted, stopped, start };
}

const SHOWN: ReadonlySet<RumorEventKind> = new Set(["rumor.exposure", "rumor.chat-post", "rumor.adopt", "rumor.shelves-empty"]);

/** What the cutaway shows during tick `tick`, with the events of the last `trail` ticks. */
export function replayAt(index: RumorReplayIndex, tick: number, trail = 6): RumorReplayMoment {
  const { replay } = index, t = Math.max(0, Math.min(replay.ticks - 1, Math.floor(tick)));
  const names = new Map(replay.residents.map((r) => [r.id, r.name.split(" ")[0] ?? r.name]));
  const states = replay.residents.map((_, i): RumorMindState => {
    if ((index.stopped[i] ?? NEVER) <= t) return 3;
    if ((index.adopted[i] ?? NEVER) < t) return 2;
    return (index.firstHeard[i] ?? NEVER) <= t ? 1 : 0;
  });
  const recent: { event: TickedRumorEvent; age: number }[] = [];
  let stock = replay.stock, shelvesEmpty = false, caption = "Wed 07:00. Three neighbours on stair A have heard the supermarket is running out of toilet paper.";
  const upTo = index.start[t + 1] ?? replay.events.length, lastTold = new Map<string, string>();
  for (let n = 0; n < upTo; n++) {
    const e = replay.events[n];
    if (!e) continue;
    if (e.kind === "rumor.exposure") lastTold.set(e.target, e.source);
    if (e.kind === "rumor.shop" && typeof e.payload["stock"] === "number") stock = e.payload["stock"];
    if (e.kind === "rumor.shelves-empty") { shelvesEmpty = true; caption = `${rumorClock(e.tick)}. Dia Market's shelf of toilet paper is empty.`; }
    if (e.kind === "rumor.adopt" && !shelvesEmpty) {
      const channel = String(e.payload["channel"]), count = Number(e.payload["distinct"]);
      if (typeof e.payload["line"] === "string") {
        caption = `${rumorClock(e.tick)}, ${names.get(e.target) ?? e.target}: “${e.payload["line"]}”`;
      } else caption = `${rumorClock(e.tick)}, ${PLACE_WORDS[channel] ?? channel}: ${names.get(lastTold.get(e.target) ?? "") ?? "a neighbour"} tells ${names.get(e.target) ?? e.target}. ` +
        `${count === 1 ? "One person" : `${count} different people`} now, so ${names.get(e.target) ?? e.target} starts repeating it.`;
    }
    if (SHOWN.has(e.kind) && t - e.tick < trail) recent.push({ event: e, age: t - e.tick });
  }
  return {
    clock: rumorClock(t), states, heard: states.filter((s) => s > 0).length, repeating: states.filter((s) => s === 2).length,
    stock, shelvesEmpty, recent, caption,
  };
}

/** Narrows parsed JSON to a replay, checking the parts the browser reads. */
export function parseRumorReplay(value: unknown): RumorReplay {
  const fail = (why: string): never => { throw new Error(`Not a lockdown rumor replay: ${why}.`); };
  if (typeof value !== "object" || value === null || Array.isArray(value)) return fail("not an object");
  const v = new Map(Object.entries(value));
  if (v.get("format") !== "noopolis.lockdown-rumor-replay.v1") fail("wrong format");
  const residents = v.get("residents"), frames = v.get("frames"), events = v.get("events"), ticks = v.get("ticks");
  if (!Array.isArray(residents) || !Array.isArray(frames) || !Array.isArray(events) || typeof ticks !== "number") return fail("missing parts");
  if (frames.length < ticks) fail("fewer frames than ticks");
  // The batch wrote it from checked data; the shape is trusted past these checks.
  return value as RumorReplay;
}

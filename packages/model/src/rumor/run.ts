// A whole run in one call, and the curves read back from its events: how many residents have heard the rumor and how
// many are repeating it at each tick. The batch reads the same events from a Simfile run and must get the same curves.
import { sha256Hex } from "../population/sha256.ts";
import { parseRumorConfig, type RumorConfigInput } from "./config.ts";
import { rumorInputs, type RumorRecording } from "./decisions.ts";
import { RumorWorld, type RumorEvent } from "./world.ts";

export interface TickedRumorEvent extends RumorEvent { readonly tick: number }

export interface RumorCurves {
  readonly people: number;
  /** Per tick, residents who heard it at least once by the end of the tick (the planted ones count from tick 0). */
  readonly heard: readonly number[];
  /** Per tick, residents repeating it during the tick. */
  readonly repeating: readonly number[];
  readonly byChannel: Readonly<Record<string, number>>;
  /** The tick the shelf ran out, or -1. */
  readonly shelvesEmpty: number;
}

/** Every event of a run, in order. */
export function runRumor(config: RumorConfigInput, seed: string, tape?: RumorRecording): { world: RumorWorld; events: TickedRumorEvent[] } {
  const world = new RumorWorld(parseRumorConfig(config), seed), events: TickedRumorEvent[] = [];
  const inputs = rumorInputs(world.config, seed, tape);
  while (world.now < world.ticks) {
    const tick = world.now;
    for (const event of world.step(inputs.get(tick))) events.push({ ...event, tick });
  }
  return { world, events };
}

/** The SHA-256 of an event stream, written one canonical line per event. */
export const rumorEventHash = (events: readonly TickedRumorEvent[]): string =>
  sha256Hex(events.map((e) => JSON.stringify([e.tick, e.kind, e.source, e.target,
    Object.keys(e.payload).sort().map((k) => [k, e.payload[k]])])).join("\n"));

/** The heard and repeating curves of a run. */
export function rumorCurves(events: readonly TickedRumorEvent[], people: number, ticks: number, repeatTicks: number): RumorCurves {
  const heardAt = new Map<string, number>(), adoptAt = new Map<string, number>(), byChannel: Record<string, number> = {};
  let shelvesEmpty = -1;
  for (const e of events) {
    if (e.kind === "rumor.plant") { heardAt.set(e.target, 0); adoptAt.set(e.target, -1); }
    if (e.kind === "rumor.exposure" && !heardAt.has(e.target)) {
      heardAt.set(e.target, e.tick);
      const channel = String(e.payload["channel"]);
      byChannel[channel] = (byChannel[channel] ?? 0) + 1;
    }
    if (e.kind === "rumor.adopt") adoptAt.set(e.target, e.tick);
    if (e.kind === "rumor.shelves-empty" && shelvesEmpty < 0) shelvesEmpty = e.tick;
  }
  const heard = new Array<number>(ticks).fill(0), repeating = new Array<number>(ticks).fill(0);
  for (const at of heardAt.values()) for (let t = Math.max(0, at); t < ticks; t++) heard[t] = (heard[t] ?? 0) + 1;
  for (const at of adoptAt.values()) for (let t = at + 1; t <= at + repeatTicks && t < ticks; t++) if (t >= 0) repeating[t] = (repeating[t] ?? 0) + 1;
  return { people, heard, repeating, byChannel, shelvesEmpty };
}

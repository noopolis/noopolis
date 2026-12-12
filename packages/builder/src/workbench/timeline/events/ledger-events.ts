// Each LLM body's ledgers as console rows: its Mneme ledger (memory/events.jsonl: memories registered, forgotten and
// promoted, recalls, the turn loop's claims and observations) and its Daimon causal ledger (telemetry/causal.jsonl, in
// the noopolis.causal-event.v1 envelope: each turn submitted and completed). Neither carries a tick, so `tickAt` places
// a row by the wall clock time it was written.
import { field, oneLine, type EventDraft, type EventType, type Namer } from "./console-event.ts";

type Loose = Readonly<Record<string, unknown>>;
export const CAUSAL_VERSION = "noopolis.causal-event.v1";

/** The console type of a Mneme ledger event: recalls and lookups read memory, everything else writes it. */
export function memoryType(type: string): EventType {
  return type === "memory.recalled" || type === "memory.located" || type.startsWith("memory.recall") ? "recall" : "memory";
}

const verbs: Readonly<Record<string, string>> = {
  "memory.registered": "remembers", "memory.forgotten": "forgets", "memory.promoted": "promotes", "memory.summarized": "summarizes",
  "memory.consolidated": "consolidates", "memory.recalled": "recalls", "memory.located": "looks up", "memory.denied": "is refused",
  "memory.claimed": "claims a wake", "memory.observed": "observes",
};

/** A memory's content as one line, whatever its kind. */
export function contentText(content: unknown): string {
  if (!content || typeof content !== "object") return "";
  const c = content as Loose;
  switch (field(c, "kind")) {
    case "text": return field(c, "text");
    case "claim": return [field(c, "subject"), field(c, "predicate"), field(c, "object")].join(" ");
    case "decision": return field(c, "decision");
    case "artifact": return field(c, "description");
    case "relationship": return [field(c, "from"), field(c, "relation"), field(c, "to")].join(" ");
    default: return field(c, "text");
  }
}

/** A row for one Mneme ledger event of `agent`. */
export function memoryRow(agent: string, event: Loose, name: Namer, tickAt: (iso: string) => number): EventDraft {
  const type = field(event, "type"), at = field(event, "createdAt");
  const secret = field(event, "sensitivity") && field(event, "sensitivity") !== "normal" ? " (" + field(event, "sensitivity") + ")" : "";
  const text = name(agent) + " " + (verbs[type] ?? type) + secret + (field(event, "scope") ? " · " + field(event, "scope") : "") + " · " + contentText(event["content"]);
  return { type: memoryType(type), kind: type || "memory", tick: tickAt(at), agent, text: oneLine(text), ref: { source: "mneme", raw: event } };
}

/** A row for one causal ledger envelope of `agent`, or null when the line is not one. */
export function causalRow(agent: string, envelope: Loose, name: Namer, tickAt: (iso: string) => number): EventDraft | null {
  if (field(envelope, "version") !== CAUSAL_VERSION) return null;
  const type = field(envelope, "type"), payload = envelope["payload"] && typeof envelope["payload"] === "object" ? envelope["payload"] as Loose : {};
  const emitter = envelope["emitter"] && typeof envelope["emitter"] === "object" ? envelope["emitter"] as Loose : {};
  const turn = field(payload, "turn_id");
  const text = name(agent) + " · " + type + (turn ? " · " + turn : "") + " · " + field(emitter, "system") + " #" + field(emitter, "seq");
  return { type: "turn", kind: type, tick: tickAt(field(envelope, "recorded_at")), agent, text: oneLine(text), ref: { source: "causal", raw: envelope } };
}

/**
 * Wall clock time to tick: the console notes the tick it saw at each moment, and a ledger line written at a time takes
 * the last tick seen at or before it. Keeps one note per tick, at most `max`, thinning the older half when full.
 */
export class WallTicks {
  private times: number[] = [];
  private ticks: number[] = [];
  private readonly max: number;
  constructor(max = 20_000) { this.max = max; }

  note(ms: number, tick: number): void {
    if (this.ticks.at(-1) === tick) return;
    if (this.ticks.length && tick < (this.ticks.at(-1) ?? 0)) this.clear();
    this.times.push(ms);
    this.ticks.push(tick);
    if (this.times.length > this.max) {
      const keep = (_: number, index: number): boolean => index >= this.max / 2 || index % 2 === 0;
      this.times = this.times.filter(keep);
      this.ticks = this.ticks.filter(keep);
    }
  }

  tickAt(iso: string): number {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms) || !this.times.length) return this.ticks.at(-1) ?? 0;
    let low = 0, high = this.times.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if ((this.times[mid] ?? 0) <= ms) low = mid + 1;
      else high = mid;
    }
    return this.ticks[Math.max(0, low - 1)] ?? 0;
  }

  clear(): void { this.times = []; this.ticks = []; }
}

const clocks = new Map<string, WallTicks>();

/** The wall clock to tick notes of a project's live session; the live dock notes every tick it shows. */
export function wallTicks(projectId: string): WallTicks {
  let clock = clocks.get(projectId);
  if (!clock) {
    clock = new WallTicks();
    clocks.set(projectId, clock);
    for (const old of clocks.keys()) if (clocks.size > 4 && old !== projectId) clocks.delete(old);
  }
  return clock;
}

// Canonical typed behavioral trace schema + timestamped "Big Brother" stage-directed screenplay renderer.
import type { MeasureCouncilSummary, MeasureWorldEvent } from "./measure-types.ts";

export interface BehaviorTraceInput {
  worldEvents: string | Iterable<MeasureWorldEvent | string>;
  councils?: string | Iterable<MeasureCouncilSummary | string>;
  simSecondsPerTick?: number;
}

export interface StateEvent {
  t: number; seq?: number; clock: string; agent: string;
  kind: "dwell" | "arrive" | "spot" | "go" | "encounter" | "wake-up" | "sleep";
  place: string; room: string; spot: string; activity: string; dwellSec: number;
  withAgent?: string; where?: string; relation?: string; reason?: string;
  /** Where a `go` set out from, when known. */
  from?: string;
  /** Where or how the run found the agent, not something they did. */
  initial?: boolean;
}

export interface SenseEvent {
  t: number; seq?: number; clock: string; agent: string; place: string; room: string;
  seenPeopleCount: number; sameRoomAwake: number; sleepersPresent: number;
  seenThingsCount: number; hasRecall: boolean; recalledText: string; hasHeard: boolean; text: string;
}

export interface ActionEvent {
  t: number; seq?: number; clock: string; agent: string; verb: string; place: string; room: string; spot: string;
  ok: boolean; result: string; item: string; section: string; to: string; amount: number;
  inspectedBeforePick: boolean;
  /** What a `wait` is for, in the agent's words. */
  reason?: string;
}

export interface MindEvent {
  t: number; seq?: number; clock: string; agent: string;
  kind:
    | "council"
    | "decision"
    | "recall"
    | "dream"
    | "deliberation"
    | "surprise"
    | "belief_update"
    | "plan_update"
    | "interoception"
    | "pantry";
  place: string; winner: string; pushesCount: number; text: string;
  surpriseScore?: number;
  mode?: string;
}

export interface SpeechEvent {
  t: number; seq?: number; clock: string; agent: string; kind: "say" | "phone" | "post";
  place: string; room: string; spot: string; volume: string; text: string; words: number;
  /** Spoken aloud at normal volume with nobody awake there to hear it: the one solo/cross-wall rule evals and floor plans share. */
  isSolo: boolean;
  sameRoomAwake: number; sleepersPresent: number; heardClear: number; heardPartial: number; heardGist: number;
  replyLagSec: number; sinceFirstWakeSec: number;
  isConflict: boolean; isRobotic: boolean; isSeedDump: boolean; hasThoughtLeak: boolean;
}

export interface BehaviorTrace {
  durationSec: number;
  startClock: string;
  endClock: string;
  simSecondsPerTick?: number;
  /** Agents the record shows asleep before their first sign of activity. */
  asleepAtStart?: string[];
  state: StateEvent[];
  sense: SenseEvent[];
  action: ActionEvent[];
  mind: MindEvent[];
  speech: SpeechEvent[];
}

export interface ScreenplaySlice {
  fromMinute?: number;
  toMinute?: number;
  places?: readonly string[];
  maxLines?: number;
}

const STAGE_VERB = /^(?:boil|make|cook|heat|check|get|wash|brush|take|sleep|nap|lie|read|watch|turn|rest|use|write|sew|hem|draw|sketch|eat|unpack|drink|sit|put|pour|collect|set)$/i;
const stageUse = (agent: string, result: string): string => {
  const m = /^You ([a-z]+)\s+(.+?)\.?$/i.exec(result.trim());
  if (!m || !STAGE_VERB.test(m[1]!)) return `${agent}: ${result}`;
  const verb = m[1]!.toLowerCase();
  const third = verb.endsWith("sh") || verb.endsWith("ch") || verb.endsWith("s") ? verb + "es" : verb + "s";
  return `${agent} ${third} ${m[2]!.replace(/\byour\b/g, "their")}`;
};
const PAID_RESULT = /^Paid \$|^Done:\s*(?:pay|buy)\b|^You put reserved /i;
/** One `use` as a stage direction; empty for a payment, which its own `bank` event already shows. */
const useDirection = (a: ActionEvent): string => {
  if (PAID_RESULT.test(a.result)) return "";
  if (/^Your account holds /i.test(a.result)) return `${a.agent} checks balance ${/\b(?:machine|atm)\b/i.test(a.item) ? "at the " + a.item : "on phone"}`;
  return stageUse(a.agent, a.result);
};

/** Text within `max` characters: up to its last whole sentence when that keeps most of it, else its last whole word. */
const clipText = (text: string, max: number): string => {
  if (text.length <= max) return text;
  const sentences = /^[\s\S]*[.!?]["'”’)]*(?=\s)/.exec(text.slice(0, max + 1))?.[0] ?? "";
  return sentences.length >= max * 0.55 ? sentences : text.slice(0, max).replace(/\s+\S*$/, "") + "…";
};

const STILL_SEC = 360;
/** The verbs that ask something of the world, so it can refuse them. */
export const ATTEMPT_VERBS: ReadonlySet<string> = new Set(["take", "hand", "use", "go", "say"]);
export interface IdleGap { agent: string; place: string; clock: string; fromSec: number; seconds: number }

/** The longest stretch each awake agent did nothing at all, longest first. Sleep and walks do not count; silent agents
 * the record never shows awake are left out. */
export function awakeIdleGaps(trace: BehaviorTrace): IdleGap[] {
  const byAgent = new Map<string, { t: number; kind: string; place: string; clock: string; initial?: boolean }[]>();
  const add = (row: { t: number; agent: string; place: string; clock: string; initial?: boolean }, kind: string): void => {
    const list = byAgent.get(row.agent) ?? [];
    list.push({ t: row.t, kind, place: row.place, clock: row.clock, ...(row.initial && { initial: true }) });
    byAgent.set(row.agent, list);
  };
  for (const row of trace.state) if (row.kind !== "dwell") add(row, row.kind);
  for (const row of trace.sense) add(row, "act");
  for (const row of trace.action) add(row, "act");
  for (const row of trace.speech) add(row, "act");
  const start = Math.min(...[...byAgent.values()].flat().map((row) => row.t)), end = start + trace.durationSec;
  const worst: IdleGap[] = [];
  for (const [agent, rows] of byAgent) {
    if (rows.every((row) => row.kind === "arrive" || row.kind === "sleep")) continue;
    rows.sort((a, b) => a.t - b.t);
    let asleep = trace.asleepAtStart?.includes(agent) ?? false, sleptAt = start, moving = false;
    let since = { t: start, place: rows[0]?.place ?? "", clock: rows[0]?.clock ?? "" };
    const best: { gap?: IdleGap } = {};
    const close = (t: number): void => {
      if (!asleep && !moving && t > since.t && t - since.t > (best.gap?.seconds ?? 0)) best.gap = { agent, place: since.place, clock: since.clock, fromSec: since.t, seconds: t - since.t };
    };
    for (const row of rows) {
      close(row.t);
      if (row.kind === "sleep") { asleep = true; sleptAt = row.t; }
      // The verb that put them to bed is logged at the same moment; anything later means they are up.
      else if (row.kind === "wake-up" || (row.kind === "act" && row.t > sleptAt)) asleep = false;
      if (row.kind === "go") moving = true;
      else if (row.kind === "arrive") moving = false;
      since = row;
    }
    close(end);
    if (best.gap) worst.push(best.gap);
  }
  return worst.sort((a, b) => b.seconds - a.seconds || a.agent.localeCompare(b.agent));
}

/** One line on how much of the whole run had anything in it, so quiet stretches cannot read as a busy scene. */
function coverageHeader(trace: BehaviorTrace): string {
  const step = trace.simSecondsPerTick ?? 60;
  const rows = [...trace.state.filter((row) => row.kind !== "dwell"), ...trace.sense, ...trace.action, ...trace.speech];
  const ticks = new Set(rows.map((row) => Math.floor(row.t / step))).size;
  const share = Math.min(100, Math.round((ticks / (Math.floor(trace.durationSec / step) + 1)) * 100));
  const verbs = trace.action.filter((a) => ATTEMPT_VERBS.has(a.verb));
  const still = awakeIdleGaps(trace).filter((gap) => gap.seconds >= STILL_SEC).map((gap) => `${gap.agent} (${Math.floor(gap.seconds / 60)}m)`);
  return `=== Run ${trace.startClock} to ${trace.endClock} (${Math.round(trace.durationSec / 60)}m) | active ${trace.simSecondsPerTick ? "ticks" : "minutes"} ${share}% | `
    + `failed verbs ${verbs.filter((a) => !a.ok).length}/${verbs.length} | Idle awake >=6m: ${still.join(", ") || "none"} ===`;
}

/** "elena tries kettle (failed: There is no kettle here.)" */
const failedAttempt = (a: ActionEvent): string => {
  const target = a.verb === "use" ? a.item || "use" : [a.verb, a.verb === "go" ? a.to : a.item].filter(Boolean).join(" ");
  return `${a.agent} tries ${target} (failed: ${clipText(a.result.split("\n")[0] || "no reason given", 120)})`;
};

/** Renders a Big-Brother-style stage-directed screenplay combining movement, encounters, shelf picks, cognition, silences, and speech. */
export function renderScreenplay(trace: BehaviorTrace, slice: ScreenplaySlice = {}): string {
  const fromSec = slice.fromMinute !== undefined ? slice.fromMinute * 60 : -Infinity;
  const toSec = slice.toMinute !== undefined ? slice.toMinute * 60 : Infinity;
  const placeSet = slice.places?.length ? new Set(slice.places) : null;
  const lines: { t: number; seq: number; place: string; text: string }[] = [];
  const inWindow = (t: number, place: string): boolean => {
    const mod = ((t % 86400) + 86400) % 86400;
    return mod >= fromSec && mod <= toSec && (!placeSet || placeSet.has(place));
  };
  const startT = trace.state[0]?.t;

  for (const s of trace.state) {
    const origin = s.kind === "go" ? s.from || s.place : s.place;
    if (s.kind === "dwell" || !(inWindow(s.t, origin) || inWindow(s.t, s.place))) continue;
    const order = s.seq ?? 0;
    if (s.initial) lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}${s.room ? "/" + s.room : ""}] *${s.agent} is ${s.kind === "sleep" ? "asleep" : "here"} as the run starts*` });
    else if (s.kind === "spot") lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}/${s.spot}] *${s.agent} walks to ${s.spot}*` });
    else if (s.kind === "arrive" && s.t !== startT) lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}] *${s.agent} arrives*` });
    else if (s.kind === "go") lines.push({ t: s.t, seq: order, place: origin, text: `${s.clock} [${origin}] *${s.agent} leaves for ${s.place}*` });
    else if (s.kind === "encounter") {
      const verb = s.relation === "together" ? "walks alongside" : s.relation === "ahead" ? "walks just behind" : s.relation === "behind" ? "walks just ahead of" : s.relation === "passing" ? "passes" : "bumps into";
      lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.where ?? "passing"}] *${s.agent} ${verb} ${s.withAgent}*` });
    }
    else if (s.kind === "wake-up") lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}/bedroom] *${s.agent} wakes up (${s.reason || "morning"})*` });
    else if (s.kind === "sleep") lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}/bedroom] *${s.agent} falls asleep (${s.reason || "bedtime"})*` });
  }
  const picksBySlot = new Map<string, { t: number; seq: number; place: string; section: string; agent: string; item: string; reserved: boolean; qty: number; total: number }>();
  for (const a of trace.action) {
    if (!inWindow(a.t, a.place)) continue;
    const order = a.seq ?? 0;
    if (a.verb === "pick") {
      const reserved = a.result.startsWith("collected reserved ");
      const slot = `${a.t}|${a.agent}|${a.place}|${a.section}|${a.item}|${reserved}`;
      const prev = picksBySlot.get(slot);
      if (prev) { prev.qty += 1; prev.total += a.amount; }
      else picksBySlot.set(slot, { t: a.t, seq: order, place: a.place, section: a.section, agent: a.agent, item: a.item, reserved, qty: 1, total: a.amount });
    }
    else if (a.verb === "bank") lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}/${a.spot || "checkout"}] *${a.agent} pays $${a.amount} (${a.item || a.result})*` });
    else if (!a.ok) lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}${a.room ? "/" + a.room : ""}] *${failedAttempt(a)}*` });
    else if (a.verb === "use" && a.item) {
      const direction = useDirection(a);
      if (direction) lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}${a.room ? "/" + a.room : ""}] *${direction}*` });
    }
    else if (a.verb === "wait") lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}${a.room ? "/" + a.room : ""}] *${a.agent} ${a.reason ? `waits (${clipText(a.reason, 120)})` : "stays quiet"}*` });
  }
  for (const p of picksBySlot.values()) {
    const qty = p.qty > 1 ? `${p.qty}x ` : "";
    const clock = trace.action.find((a) => a.t === p.t)?.clock ?? "";
    const desc = p.reserved
      ? `${p.agent} collects reserved ${qty}${p.item} ($${p.total}) from behind the till`
      : `${p.agent} puts ${qty}${p.item} ($${p.total}) in basket`;
    lines.push({ t: p.t, seq: p.seq, place: p.place, text: `${clock} [${p.place}/${p.section}] *${desc}*` });
  }
  const lastRecallByAgent = new Map<string, string>();
  for (const m of trace.mind) {
    if (!inWindow(m.t, m.place)) continue;
    const order = m.seq ?? 0;
    if (m.kind === "recall") {
      const sig = m.text.slice(0, 80).toLowerCase();
      if (lastRecallByAgent.get(m.agent) === sig) continue;
      lastRecallByAgent.set(m.agent, sig);
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (memory: ${m.agent} recalls "${clipText(m.text, 120)}")` });
    } else if (m.kind === "dream") {
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}/bedroom] (REM dream [${m.winner}]: ${m.agent} — "${clipText(m.text, 140)}")` });
    } else if (m.kind === "deliberation" && (m.mode || "s2") === "s2" && m.text.trim()) {
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (S2 private [${m.winner}]: ${m.agent} — "${clipText(m.text, 240)}")` });
    } else if (m.kind === "surprise" && (m.surpriseScore ?? 0) >= 0.45) {
      const score = (m.surpriseScore ?? 0).toFixed(2);
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (surprise ${score}: ${m.agent} — "${clipText(m.text, 140)}")` });
    } else if (m.kind === "belief_update") {
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (belief revised: ${m.agent} [${m.winner}] = "${clipText(m.text, 140)}")` });
    }
  }
  for (const sp of trace.speech) {
    if (!inWindow(sp.t, sp.place)) continue;
    const tag = sp.kind === "phone" ? "text" : sp.kind === "post" ? "post" : sp.volume !== "normal" ? sp.volume : "";
    const meta = [tag, sp.replyLagSec >= 0 ? `${sp.replyLagSec}s lag` : "", sp.sleepersPresent > 0 ? `${sp.sleepersPresent} asleep` : ""].filter(Boolean).join(", ");
    lines.push({ t: sp.t, seq: sp.seq ?? 0, place: sp.place, text: `${sp.clock} [${sp.place}${sp.room ? "/" + sp.room : ""}] ${sp.agent}${meta ? ` (${meta})` : ""}: "${sp.text}"` });
  }

  lines.sort((a, b) => a.t - b.t || a.seq - b.seq);
  if (!lines.length) return "";
  const capped = lines.slice(0, slice.maxLines ?? 400);
  const out: string[] = [coverageHeader(trace)];
  let prevT: number | undefined;
  for (const row of capped) {
    if (prevT !== undefined && row.t - prevT >= 120) {
      out.push(`--- ${Math.round((row.t - prevT) / 60)}m quiet ---`);
    }
    out.push(row.text);
    prevT = row.t;
  }
  if (capped.length < lines.length) out.push(`--- ${lines.length - capped.length} later lines cut at ${capped.at(-1)?.text.slice(0, 8) ?? "the start"} ---`);
  return out.join("\n");
}

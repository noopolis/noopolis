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
  withAgent?: string; where?: string; reason?: string;
}

export interface SenseEvent {
  t: number; clock: string; agent: string; place: string; room: string;
  seenPeopleCount: number; sameRoomAwake: number; sleepersPresent: number;
  seenThingsCount: number; hasRecall: boolean; recalledText: string; hasHeard: boolean; text: string;
}

export interface ActionEvent {
  t: number; seq?: number; clock: string; agent: string; verb: string; place: string; room: string; spot: string;
  ok: boolean; result: string; item: string; section: string; to: string; amount: number;
  inspectedBeforePick: boolean;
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
  sameRoomAwake: number; sleepersPresent: number; heardClear: number; heardPartial: number; heardGist: number;
  replyLagSec: number; sinceFirstWakeSec: number;
  isConflict: boolean; isRobotic: boolean; isSeedDump: boolean; hasThoughtLeak: boolean;
}

export interface BehaviorTrace {
  durationSec: number;
  startClock: string;
  endClock: string;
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

const STAGE_VERB = /^(?:boil|make|cook|heat|check|get|wash|brush|take|sleep|nap|lie|read|watch|turn|rest|use|write|sew|hem|draw|sketch|eat|unpack|drink|sit|put)$/i;
const stageUse = (agent: string, result: string): string => {
  const m = /^You ([a-z]+)\s+(.+?)\.?$/i.exec(result.trim());
  if (!m || !STAGE_VERB.test(m[1]!)) return `${agent}: ${result}`;
  const verb = m[1]!.toLowerCase();
  const third = verb.endsWith("sh") || verb.endsWith("ch") || verb.endsWith("s") ? verb + "es" : verb + "s";
  return `${agent} ${third} ${m[2]}`;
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
    if (s.kind === "dwell" || !inWindow(s.t, s.place)) continue;
    const order = s.seq ?? 0;
    if (s.kind === "spot") lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}/${s.spot}] *${s.agent} walks to ${s.spot}*` });
    else if (s.kind === "arrive" && s.t !== startT) lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}] *${s.agent} arrives*` });
    else if (s.kind === "encounter") lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.where ?? "passing"}] *${s.agent} bumps into ${s.withAgent}*` });
    else if (s.kind === "wake-up") lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}/bedroom] *${s.agent} wakes up (${s.reason || "morning"})*` });
    else if (s.kind === "sleep") lines.push({ t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}/bedroom] *${s.agent} falls asleep (${s.reason || "bedtime"})*` });
  }
  for (const a of trace.action) {
    if (!inWindow(a.t, a.place)) continue;
    const order = a.seq ?? 0;
    if (a.verb === "pick") lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}/${a.section}] *${a.agent} puts ${a.item} ($${a.amount}) in basket*` });
    else if (a.verb === "bank") lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}/${a.spot || "checkout"}] *${a.agent} pays $${a.amount} (${a.item || a.result})*` });
    else if (a.verb === "use" && a.ok && a.item) lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}/${a.room || "-"}] *${stageUse(a.agent, a.result)}*` });
    else if (a.verb === "wait" && a.ok) lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}/${a.room || "-"}] *${a.agent} stays quiet*` });
  }
  const lastRecallByAgent = new Map<string, string>();
  for (const m of trace.mind) {
    if (!inWindow(m.t, m.place)) continue;
    const order = m.seq ?? 0;
    if (m.kind === "recall") {
      const sig = m.text.slice(0, 80).toLowerCase();
      if (lastRecallByAgent.get(m.agent) === sig) continue;
      lastRecallByAgent.set(m.agent, sig);
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (memory: ${m.agent} recalls "${m.text.slice(0, 120)}")` });
    } else if (m.kind === "dream") {
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}/bedroom] (REM dream [${m.winner}]: ${m.agent} — "${m.text.slice(0, 140)}")` });
    } else if (m.kind === "deliberation" && (m.mode || "s2") === "s2" && m.text.trim()) {
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (S2 private [${m.winner}]: ${m.agent} — "${m.text.slice(0, 160)}")` });
    } else if (m.kind === "surprise" && (m.surpriseScore ?? 0) >= 0.45) {
      const score = (m.surpriseScore ?? 0).toFixed(2);
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (surprise ${score}: ${m.agent} — "${m.text.slice(0, 140)}")` });
    } else if (m.kind === "belief_update") {
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (belief revised: ${m.agent} [${m.winner}] = "${m.text.slice(0, 140)}")` });
    }
  }
  for (const sp of trace.speech) {
    if (!inWindow(sp.t, sp.place)) continue;
    const tag = sp.kind === "phone" ? "text" : sp.kind === "post" ? "post" : sp.volume !== "normal" ? sp.volume : "";
    const meta = [tag, sp.replyLagSec >= 0 ? `${sp.replyLagSec}s lag` : "", sp.sleepersPresent > 0 ? `${sp.sleepersPresent} asleep` : ""].filter(Boolean).join(", ");
    lines.push({ t: sp.t, seq: sp.seq ?? 0, place: sp.place, text: `${sp.clock} [${sp.place}/${sp.room || "-"}] ${sp.agent}${meta ? ` (${meta})` : ""}: "${sp.text}"` });
  }

  lines.sort((a, b) => a.t - b.t || a.seq - b.seq);
  const capped = lines.slice(0, slice.maxLines ?? 140);
  const out: string[] = [];
  let prevT: number | undefined;
  for (const row of capped) {
    if (prevT !== undefined && row.t - prevT >= 120) {
      out.push(`--- ${Math.round((row.t - prevT) / 60)}m quiet ---`);
    }
    out.push(row.text);
    prevT = row.t;
  }
  return out.join("\n");
}

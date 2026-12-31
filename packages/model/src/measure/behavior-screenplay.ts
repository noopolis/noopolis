import { personalTransfers } from "./personal-transfers.ts";
import { spokenAccessRows } from "./spoken-access.ts";
import { aisleTrips } from "./aisle-trips.ts";
import { indoorApproaches } from "./indoor-approaches.ts";
import { bodyCoverage } from "./body-intervals.ts";
// Stage directions and observable or diagnostic screenplays for a run.
import { ATTEMPT_VERBS, awakeIdleGaps, traceStart } from "./activity-evidence.ts";
import { formatClock } from "./trace-clock.ts";
import type { ActionEvent, BehaviorTrace, BodySpan, ScreenplaySlice } from "./behavior-types.ts";

const STAGE_VERB = /^(?:boil|make|cook|heat|check|get|wash|brush|take|sleep|nap|lie|read|watch|turn|rest|use|write|sew|hem|draw|sketch|eat|unpack|drink|sit|put|pour|collect|set)$/i;
const stageUse = (agent: string, result: string): string => {
  const m = /^You ([a-z]+)\s+(.+?)\.?$/i.exec(result.trim());
  if (!m?.[1] || !m[2] || !STAGE_VERB.test(m[1])) return `${agent}: ${result}`;
  const verb = m[1].toLowerCase();
  const third = verb.endsWith("sh") || verb.endsWith("ch") || verb.endsWith("s") ? verb + "es" : verb + "s";
  return `${agent} ${third} ${m[2].replace(/\byour\b/g, "their")}`;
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
/** One line on how much of the whole run had anything in it, so quiet stretches cannot read as a busy scene. */
function coverageHeader(trace: BehaviorTrace): string {
  const step = trace.simSecondsPerTick ?? 60;
  const rows = [...trace.state.filter(row => row.kind !== "dwell" && !row.initial), ...trace.action.filter(row => row.ok && ATTEMPT_VERBS.has(row.verb)), ...trace.speech];
  const ticks = new Set(rows.map((row) => Math.floor(row.t / step))).size;
  const share = Math.min(100, Math.round((ticks / (Math.floor(trace.durationSec / step) + 1)) * 100));
  const verbs = trace.action.filter((a) => ATTEMPT_VERBS.has(a.verb));
  const still = awakeIdleGaps(trace).filter((gap) => gap.seconds >= STILL_SEC).map((gap) => `${gap.agent} (${Math.floor(gap.seconds / 60)}m)`);
  return `=== Run ${trace.startClock} to ${trace.endClock} (${Math.round(trace.durationSec / 60)}m) | event ${trace.simSecondsPerTick ? "ticks" : "minutes"} ${share}% | `
    + `failed verbs ${verbs.filter((a) => !a.ok).length}/${verbs.length} | Awake without observed activity >=6m: ${still.join(", ") || "none"} ===`;
}

/** "elena tries kettle (failed: There is no kettle here.)" */
const failedAttempt = (a: ActionEvent): string => {
  const target = a.verb === "use" ? a.item || "use" : [a.verb, a.verb === "go" ? a.to : a.item].filter(Boolean).join(" ");
  return `${a.agent} tries ${target} (failed: ${clipText(a.result.split("\n")[0] || "no reason given", 120)})`;
};

/** Renders a Big-Brother-style stage-directed screenplay combining movement, encounters, shelf picks, cognition, silences, and speech. */
/** Retain context around a speaker or addressee, including earlier lines at that
 * place. Listener metadata is optional and never consulted for speech-only views. */
export function exchangesInvolving(trace: BehaviorTrace, ids: readonly string[], includeListeners = false) {
  const known = new Set([...trace.state, ...trace.sense, ...trace.speech, ...trace.action, ...trace.body?.spans ?? []].map(e => e.agent));
  if (!ids.length || ids.some(id => !id || !known.has(id))) throw Error("Name recorded participants.");
  const selected = new Set<BehaviorTrace["speech"][number]>();
  const groups = new Map<string, BehaviorTrace["speech"]>();
  const finish = (group: BehaviorTrace["speech"]) => {
    if (group.some(s => ids.includes(s.agent) || (s.to && ids.includes(s.to)) || s.called?.some(id => ids.includes(id))
        || (includeListeners && Object.keys(s.heardBy ?? {}).some(id => ids.includes(id))))) {
      for (const s of group) selected.add(s);
    }
  };
  for (const s of trace.speech) {
    if (s.kind !== "say") continue;
    const group = groups.get(s.place) ?? [];
    const prior = group.at(-1);
    if (prior && s.t - prior.t > 30) { finish(group); group.length = 0; }
    group.push(s);
    groups.set(s.place, group);
  }
  for (const group of groups.values()) finish(group);
  return selected;
}

function stageRows(input: BehaviorTrace, slice: ScreenplaySlice, follow?: readonly string[]) {
  const trace = bodyCoverage(input).trace;
  // In a studio, hearing can carry across a single room even when people
  // stand in different areas. Never infer an area from a later body frame.
  const area = (room: string, zone?: string) => slice.observableOnly && room === "open room" && zone && zone !== room
    ? room + " · " + zone : room;
  const fromSec = slice.fromMinute !== undefined ? slice.fromMinute * 60 : -Infinity;
  const toSec = slice.toMinute !== undefined ? slice.toMinute * 60 : Infinity;
  const placeSet = slice.places?.length ? new Set(slice.places) : null;
  const lines: { t: number; seq: number; place: string; text: string; participants: string[]; spokenId?: string }[] = [];
  const inWindow = (t: number, place: string): boolean => {
    const mod = ((t % 86400) + 86400) % 86400;
    return mod >= fromSec && mod <= toSec && (!placeSet || placeSet.has(place));
  };
  const startT = trace.state[0]?.t;
  const reached = new Set(aisleTrips(trace).rows.map(r => r.arrivalSeq));

  if (slice.observableOnly && trace.body && trace.simSecondsPerTick) {
    const start = traceStart(trace), step = trace.simSecondsPerTick;
    const underway = indoorApproaches(trace).flatMap(r => r.windows);
    const arrivals = trace.state.filter(e => e.kind === "arrive" && e.spot === "doorway");
    const last = new Map<string, BodySpan>();
    const show = (span: BodySpan, t: number, detail: string) => {
      const place = span.place || (span.activity === "walking" ? "en route" : "unknown");
      if (!inWindow(t, place)) return;
      const doorway = arrivals.some(e => e.agent === span.agent && e.place === place && e.t === t);
      const at = [place, area(span.room, span.zone)].filter(Boolean).join("/") + (doorway ? " · arrival spot doorway" : "");
      const crossing = underway.some(w => w.agent === span.agent && w.t <= t && t < w.until);
      const state = crossing ? "destination shown during indoor travel" : span.sleeping ? "asleep" : span.activity || "no activity shown";
      const status = span.activity === "walking" && span.stationary ? ", no measured movement" + (span.navigation ? " (" + span.navigation + ")" : "") : "";
      lines.push({ participants: [span.agent], t, seq: Number.MAX_SAFE_INTEGER, place, text: `${formatClock(t)} [${at}] *${span.agent} ${detail}, ${state}${status}*` });
    };
    for (const span of trace.body.spans) {
      const prev = last.get(span.agent);
      if (!prev || prev.end !== span.begin || prev.place !== span.place || area(prev.room, prev.zone) !== area(span.room, span.zone)
          || prev.activity !== span.activity || prev.stationary !== span.stationary || prev.navigation !== span.navigation || prev.sleeping !== span.sleeping) {
        show(span, start + span.begin * step, prev && prev.end !== span.begin ? "seen after gap" : "seen");
      }
      last.set(span.agent, span);
    }
    for (const arrival of trace.state.filter(s => s.kind === "arrive" && !s.initial)) {
      const tick = (arrival.t - start) / step;
      const span = trace.body.spans.find(f => f.agent === arrival.agent && f.begin < tick && f.end > tick);
      if (span && span.place !== arrival.place) show(span, arrival.t, "still seen");
    }
    for (const span of last.values()) {
      if (span.activity === "walking" && span.end * step === trace.durationSec) show(span, start + (span.end - 1) * step, "last frame");
    }
  }
  for (const s of trace.state) {
    const origin = s.kind === "go" ? s.from || s.place : s.place;
    if (s.kind === "dwell" || !(inWindow(s.t, origin) || inWindow(s.t, s.place))) continue;
    const order = s.seq ?? 0;
    if (s.kind === "spot" && s.aisleTo) {
      const plan = s.aisleSec && slice.observableOnly ? " (" + s.aisleSec + "s planned)" : "";
      lines.push({ participants: [s.agent], t: s.t, seq: order, place: s.place,
        text: `${s.clock} [${s.place}] *${s.agent} starts walking to ${s.aisleTo}${plan}*` });
    } else if (s.kind === "spot" && s.seq !== undefined && reached.has(s.seq)) {
      lines.push({ participants: [s.agent], t: s.t, seq: order, place: s.place,
        text: `${s.clock} [${s.place}/${s.spot}] *${s.agent} reaches ${s.spot}*` });
    } else if (s.initial) lines.push({ participants: [s.agent, s.withAgent ?? ""], t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}${s.room ? "/" + area(s.room, s.spot) : ""}] *${s.agent} is ${s.kind === "sleep" ? "asleep" : "here"} as the run starts*` });
    else if (s.kind === "spot") lines.push({ participants: [s.agent, s.withAgent ?? ""], t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}/${s.room === "open room" && slice.observableOnly ? area(s.room, s.spot) : s.spot}] *${s.agent} walks to ${s.spot}${slice.observableOnly && s.travelSec ? " (" + s.travelSec + "s planned)" : ""}*` });
    else if (s.kind === "arrive" && s.t !== startT) lines.push({ participants: [s.agent, s.withAgent ?? ""], t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}] *${s.agent} arrives${slice.observableOnly && s.spot === "doorway" ? " at the doorway" : ""}*` });
    else if (s.kind === "go") lines.push({ participants: [s.agent, s.withAgent ?? ""], t: s.t, seq: order, place: origin, text: `${s.clock} [${origin}] *${s.agent} leaves for ${s.place}*` });
    else if (s.kind === "encounter") {
      const verb = s.relation === "together" ? "walks alongside" : s.relation === "ahead" ? "walks just behind" : s.relation === "behind" ? "walks just ahead of" : s.relation === "passing" ? "passes" : "bumps into";
      lines.push({ participants: [s.agent, s.withAgent ?? ""], t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.where ?? "passing"}] *${s.agent} ${verb} ${s.withAgent}*` });
    }
    else if (s.kind === "wake-up") lines.push({ participants: [s.agent, s.withAgent ?? ""], t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}/bedroom] *${s.agent} wakes up (${slice.observableOnly ? "observed" : s.reason || "morning"})*` });
    else if (s.kind === "sleep") lines.push({ participants: [s.agent, s.withAgent ?? ""], t: s.t, seq: order, place: s.place, text: `${s.clock} [${s.place}/bedroom] *${s.agent} falls asleep (${slice.observableOnly ? "observed" : s.reason || "bedtime"})*` });
  }
  // The transfer is the observable event. The next tool acknowledgement
  // often describes it again, sometimes using a nickname or a requested quantity.
  const reported = new Set<ActionEvent>();
  const markResult = (e: { agent: string; t: number; seq?: number }, verb: string) => {
    if (e.seq === undefined) return;
    const result = trace.action.find(a => a.agent === e.agent && a.t === e.t && a.outcomeSource
      && (a.seq ?? 0) > (e.seq ?? 0));
    if (result?.ok && result.verb === verb) { reported.add(result); return result; }
  };
  if (slice.observableOnly) for (const e of trace.transfers ?? []) {
    if (!inWindow(e.t, e.place)) continue;
    const result = markResult(e, e.kind === "take" ? "take" : "hand");
    const spot = result?.place === e.place && result.room === "open room" && result.spot === e.spot
      ? area(result.room, e.spot) : e.spot;
    const where = [e.place, spot].filter(Boolean).join("/");
    const n = e.count && e.count > 1 && e.item !== "cash " + e.count ? e.count + " × " : "";
    const item = n + e.item;
    const description = e.kind === "hand" ? "offers " + item + (e.to ? " to " + e.to : "")
      : e.kind === "leave-item" ? "puts down " + item
      : e.pantryTask ? "takes " + item + " from the pantry"
      : e.from ? "takes " + item + " from " + e.from : "picks up " + item;
    lines.push({ participants: [e.agent, e.to, e.from].filter(Boolean), t: e.t, seq: e.seq, place: e.place,
      text: `${e.clock} [${where}] *${e.agent} ${description}*` });
  }
  // The transfer log and the successful tool result name one posting.
  // An unpaired command or a refusal stays visible.
  if (slice.observableOnly) {
    for (const r of personalTransfers(trace).rows) {
      if (r.command === null) continue;
      const ledger = trace.action.find(a => a.seq === r.seq);
      const result = trace.action.find(a => a.seq === r.command);
      if (ledger && result && inWindow(ledger.t, ledger.place)) reported.add(result);
    }
  }
  const picksBySlot = new Map<string, { t: number; seq: number; place: string; section: string; agent: string; item: string; reserved: boolean; qty: number; total: number }>();
  for (const a of trace.action) {
    if (!inWindow(a.t, a.place) || reported.has(a)) continue;
    if (slice.observableOnly && a.verb === "pick") markResult(a, "take");
    if (slice.observableOnly && a.verb === "return-item") markResult(a, "hand");
    const order = a.seq ?? 0;
    if (a.verb === "pick") {
      const reserved = a.result.startsWith("collected reserved ");
      const slot = `${a.t}|${a.agent}|${a.place}|${a.section}|${a.item}|${reserved}`;
      const prev = picksBySlot.get(slot);
      if (prev) { prev.qty += 1; prev.total += a.amount; }
      else picksBySlot.set(slot, { t: a.t, seq: order, place: a.place, section: a.section, agent: a.agent, item: a.item, reserved, qty: 1, total: a.amount });
    }
    else if (a.verb === "withdraw-offer") {
      lines.push({ participants: [a.agent, a.to], t: a.t, seq: order, place: a.place,
        text: `${a.clock} [${a.place}] *${a.agent} draws back ${a.item} previously offered to ${a.to}*` });
    }
    else if (a.verb === "return-item" || a.verb === "abandon-basket") {
      const change = a.verb === "return-item" ? "returns " + (a.reserved ? "reserved " : "") + a.item + " from the basket" : "leaves the unpaid basket behind";
      lines.push({ participants: [a.agent], t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}] *${a.agent} ${change}*` });
    }
    else if (a.verb === "bank" && a.transfer) {
      const where = [a.place, area(a.room, a.spot)].filter(Boolean).join("/");
      lines.push({ participants: [a.agent, a.transfer.party].filter(Boolean), t: a.t, seq: order, place: a.place,
        text: `${a.clock} [${where}] *${a.agent} transfers $${a.amount} to ${a.transfer.party || "unknown recipient"}*` });
    }
    else if (a.verb === "bank") lines.push({ participants: [a.agent, a.to], t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}/${a.spot || "checkout"}] *${a.agent} pays $${a.amount} (${a.item || a.result})*` });
    else if (!a.ok) lines.push({ participants: [a.agent, a.to], t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}${a.room ? "/" + area(a.room, a.spot) : ""}] *${failedAttempt(a)}*` });
    else if (a.verb === "use" && a.item) {
      const direction = useDirection(a);
      if (direction) lines.push({ participants: [a.agent, a.to], t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}${a.room ? "/" + area(a.room, a.spot) : ""}] *${direction}*` });
    }
    else if (a.verb === "hand" || a.verb === "take" || a.verb === "look") {
      const action = a.verb === "hand" && /^You hold out/.test(a.result) ? "offers" : a.verb;
      lines.push({ participants: [a.agent, a.to], t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}/${a.room}] *${a.agent} ${action} ${a.item} — ${clipText(a.result, 180)}*` });
    }
    else if (!slice.observableOnly && a.verb === "wait") lines.push({ participants: [a.agent, a.to], t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}${a.room ? "/" + a.room : ""}] *${a.agent} ${a.reason ? `waits (${clipText(a.reason, 120)})` : "stays quiet"}*` });
  }
  for (const p of picksBySlot.values()) {
    const qty = p.qty > 1 ? `${p.qty}x ` : "";
    const clock = trace.action.find((a) => a.t === p.t)?.clock ?? "";
    const desc = p.reserved
      ? `${p.agent} collects reserved ${qty}${p.item} ($${p.total}) from behind the till`
      : `${p.agent} puts ${qty}${p.item} ($${p.total}) in basket`;
    lines.push({ participants: [p.agent], t: p.t, seq: p.seq, place: p.place, text: `${clock} [${p.place}/${p.section}] *${desc}*` });
  }
  const lastRecallByAgent = new Map<string, string>();
  if (slice.observableOnly) for (const m of trace.mind) {
    if (!m.addition || m.addition.taskId || !inWindow(m.t, m.place)) continue;
    const { count, staple } = m.addition;
    lines.push({ participants: [], t: m.t, seq: m.seq ?? 0, place: m.place,
      text: `${m.clock} [${m.place}] *household stock increases by ${count} × ${staple || "item"} (actor unverified)*` });
  }
  for (const row of trace.stockChanges ?? []) if (row.kind === "unpacked" && inWindow(row.t, row.place)) {
    lines.push({ participants: [row.agent], t: row.t, seq: row.seq, place: row.place, text: `${row.clock} [${row.place}] *${row.agent} puts away ${row.count} × ${row.item}*` });
  }
  for (const task of trace.tasks ?? []) {
    if (task.kind === "start" || !inWindow(task.t, task.place)) continue;
    const detail = task.reason ? ` (${task.reason})` : "";
    lines.push({ participants: [task.agent], t: task.t, seq: task.seq, place: task.place, text: `${task.clock} [${task.place}/${area(task.room, task.zone)}] *${task.agent} ${task.kind} ${task.label}${detail}*` });
  }
  for (const m of slice.observableOnly ? [] : trace.mind) {
    if (!inWindow(m.t, m.place)) continue;
    const order = m.seq ?? 0;
    if (m.kind === "recall") {
      const sig = m.text.slice(0, 80).toLowerCase();
      if (lastRecallByAgent.get(m.agent) === sig) continue;
      lastRecallByAgent.set(m.agent, sig);
      lines.push({ participants: [m.agent], t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (memory: ${m.agent} recalls "${clipText(m.text, 120)}")` });
    } else if (m.kind === "dream") {
      lines.push({ participants: [m.agent], t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}/bedroom] (REM dream [${m.winner}]: ${m.agent} — "${clipText(m.text, 140)}")` });
    } else if (m.kind === "deliberation" && (m.mode || "s2") === "s2" && m.text.trim()) {
      lines.push({ participants: [m.agent], t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (S2 private [${m.winner}]: ${m.agent} — "${clipText(m.text, 240)}")` });
      if (m.stance && m.stance !== m.text) lines.push({ participants: [m.agent], t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (stance: ${m.agent} — "${m.stance}")` });
    } else if (m.kind === "plan_update") {
      lines.push({ participants: [m.agent], t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (plan: ${m.agent} — ${m.winner} / ${m.text})` });
    } else if (m.kind === "surprise" && (m.surpriseScore ?? 0) >= 0.45) {
      const score = (m.surpriseScore ?? 0).toFixed(2);
      lines.push({ participants: [m.agent], t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (surprise ${score}: ${m.agent} — "${clipText(m.text, 140)}")` });
    } else if (m.kind === "belief_update") {
      lines.push({ participants: [m.agent], t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (belief revised: ${m.agent} [${m.winner}] = "${clipText(m.text, 140)}")` });
    }
  }
  for (const draft of trace.drafts ?? []) {
    if (!inWindow(draft.t, draft.place)) continue;
    const what = draft.kind === "phone-draft" ? "starts writing a text" : "stops without sending a text";
    lines.push({ participants: [draft.agent], t: draft.t, seq: draft.seq, place: draft.place,
      text: `${draft.clock} [phone] *${draft.agent} ${what} to ${draft.to}*` });
  }
  for (const row of trace.textPresentations ?? []) {
    if (!inWindow(row.t, "")) continue;
    lines.push({ participants: [row.agent], t: row.t, seq: row.seq, place: "", text: `${row.clock} [phone] *${row.agent} is shown a text from ${row.from}*` });
  }
  const selected = follow && exchangesInvolving(trace, follow, true);
  const rows = follow ? lines.filter(row => row.participants.some(id => follow.includes(id))) : lines;
  // This is a sound in the scene. Neither a prompt nor an individual's participation follows from it.
  if (slice.observableOnly) for (const sound of trace.publicSounds ?? []) {
    if (!inWindow(sound.t, "street") || (sound.phase !== "started" && sound.phase !== "ended")) continue;
    const phase = sound.phase === "started" ? "starts" : "ends";
    rows.push({ participants: [], t: sound.t, seq: sound.seq, place: "street", text: `${sound.clock} [street] *clapping ${phase}*` });
  }
  for (const sp of trace.speech) {
    if (!inWindow(sp.t, sp.place)) continue;
    if (follow && (sp.kind === "say" ? !selected?.has(sp) : !follow.includes(sp.agent) && !(sp.to && follow.includes(sp.to)))) continue;
    const tag = sp.kind === "phone" ? "text" : sp.kind === "post" ? "post" : sp.volume !== "normal" ? sp.volume : "";
    const heard = Object.entries(sp.heardBy ?? {}).map(([who, band]) => {
      const record = sp.receipts?.[who];
      const detail = record?.words ? " “" + clipText(record.words, 180) + "”" : record?.masked ? " (all words masked)" : "";
      return who + " " + band + detail;
    }).join(", ");
    const audience = sp.kind === "say" && sp.line ? "heard: " + (heard || "none recorded") : "";
    const meta = [tag, audience, sp.to ? `to ${sp.to}` : "", sp.sleepersPresent > 0 ? `${sp.sleepersPresent} asleep` : ""].filter(Boolean).join(", ");
    const location = slice.observableOnly && sp.kind === "say" && sp.spot === "doorway" && sp.room !== "doorway"
      ? [sp.room, sp.spot].filter(Boolean).join(" · ") : area(sp.room, sp.zone);
    rows.push({ ...(sp.kind === "say" && sp.line && { spokenId: sp.line }), participants: sp.kind === "phone" ? [sp.agent] : [sp.agent, sp.to ?? "", ...Object.keys(sp.heardBy ?? {})], t: sp.t, seq: sp.seq ?? 0, place: sp.place, text: `${sp.clock} [${sp.place}${location ? "/" + location : ""}] ${sp.agent}${meta ? ` (${meta})` : ""}: "${sp.text}"` });
  }

  return rows.sort((a, b) => a.t - b.t || a.seq - b.seq);
}

/** Absolute simulated times preserve ordering across midnight. No private memory, thoughts or wait reasons. */
export function observableRows(trace: BehaviorTrace) {
  return stageRows(trace, { observableOnly: true });
}

export function renderScreenplay(trace: BehaviorTrace, slice: ScreenplaySlice = {}): string {
  return render(trace, slice);
}

export function followedScreenplay(trace: BehaviorTrace, ids: readonly string[]) {
  return render(trace, { observableOnly: true }, ids);
}

/** Extra evidence for a separate review only. The ordinary observer
 * and speech readings stay independent of decision telemetry. */
export function decisionInputScreenplay(trace: BehaviorTrace) {
  return render(trace, { observableOnly: true }, undefined, true);
}

function render(trace: BehaviorTrace, slice: ScreenplaySlice, follow?: readonly string[], inputs = false) {
  const lines = stageRows(trace, slice, follow);
  if (inputs) {
    lines.push(...spokenAccessRows(trace));
    lines.sort((a, b) => a.t - b.t || a.seq - b.seq);
  }
  if (!lines.length) return "";
  const capped = lines.slice(0, slice.maxLines ?? lines.length);
  const out: string[] = [slice.observableOnly ? `=== Run ${trace.startClock} to ${trace.endClock}, ${trace.simSecondsPerTick ?? "unknown"}s per tick ===` : coverageHeader(trace)];
  if (slice.observableOnly) out.push("Speech times are onsets. Hearing is a simulation record. A refusal is an attempt. Holding out an item is only an offer. A take confirms receipt. "
    + (trace.body ? "Seen describes the body after events on that tick. No activity shown can mean rest or missing information." : "No body frames available."));
  if (inputs) out.push("Decision input marks the first verified appearance of spoken words for that listener. "
    + "Events in the same second follow log order. Missing evidence is inconclusive. Access alone cannot establish a reply.");
  if (follow) out.push("Following " + follow.join(", ") + ". Other events are omitted. Local conversations can include bystanders."
    + " A text addressed to someone need not have been read. A street sound need not have been heard.");
  let prevT: number | undefined;
  for (const row of capped) {
    if (prevT !== undefined && row.t - prevT >= 120) {
      out.push(`--- ${Math.round((row.t - prevT) / 60)}m ${slice.observableOnly ? "until next recorded change" : "quiet"} ---`);
    }
    out.push(row.text.replace(/[\r\n\u2028\u2029]+/g, " "));
    prevT = row.t;
  }
  if (capped.length < lines.length) out.push(`--- ${lines.length - capped.length} later lines cut at ${capped.at(-1)?.text.slice(0, 8) ?? "the start"} ---`);
  return out.join("\n");
}

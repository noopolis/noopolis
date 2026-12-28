// Normalizes any Noopolis world/council/memory trace into 5 typed behavioral streams (`state`, `sense`, `action`,
// `mind`, `speech`) plus a timestamped "Big Brother" stage-directed screenplay renderer for declarative evaluation.
import type { MeasureCouncilSummary, MeasureWorldEvent } from "./measure-types.ts";

export interface BehaviorTraceInput {
  worldEvents: string | Iterable<MeasureWorldEvent | string>;
  councils?: string | Iterable<MeasureCouncilSummary | string>;
  simSecondsPerTick?: number;
}

export interface StateEvent {
  t: number; seq?: number; clock: string; agent: string; kind: "dwell" | "arrive" | "spot" | "go" | "encounter" | "wake-up" | "sleep";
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
  t: number; seq?: number; clock: string; agent: string; kind: "council" | "decision" | "recall" | "dream";
  place: string; winner: string; pushesCount: number; text: string;
}

export interface SpeechEvent {
  t: number; seq?: number; clock: string; agent: string; kind: "say" | "phone" | "post";
  place: string; room: string; spot: string; volume: string; text: string; words: number;
  sameRoomAwake: number; sleepersPresent: number; heardClear: number; heardPartial: number; heardGist: number;
  replyLagSec: number; sinceFirstWakeSec: number; isConflict: boolean; isRobotic: boolean; isSeedDump: boolean;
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

const ROBOTIC = /\b(?:(?:cannot|can['’]t)\s+confirm|without checking|paid by card|scheduled for \d{1,2}:\d{2}|as an ai|language model|simulation|my system prompt)\b/i;
const CONFLICT = /\b(?:why didn['’]t you tell me|you['’]re hiding|stop lying|unopened|how much did you borrow|who is seba|sick of this|don['’]t lie to me|what are you hiding|shut up)\b/i;
const SEED_DUMP = /\b(?:invoice|madrid|envelope|landlord|borrowed|seba|ram[oó]n|hinges|renault|on hold)\b/i;
const FAILED_RESULT = /^(?:You cannot|There is no |Nobody |You need |You do not |Only staff |Go to |The bathroom door is shut|You are asleep|You are on the move|You still have unpaid|Store rationing limit|Multiple options here|The moment passed|You already moved on|No place or spot)/i;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function* rowsOf(source: string | Iterable<object | string>): Generator<Record<string, unknown>> {
  for (const row of typeof source === "string" ? source.split("\n") : source) {
    if (typeof row === "string" && !row.trim()) continue;
    const value: unknown = typeof row === "string" ? JSON.parse(row) : row;
    if (value && typeof value === "object" && !Array.isArray(value)) yield value as Record<string, unknown>;
  }
}

export function formatClock(seconds: number): string {
  const s = ((Math.floor(seconds) % 86400) + 86400) % 86400;
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return hh + ":" + mm + ":" + ss;
}

function minuteOf(event: Record<string, unknown>): number | undefined {
  if (finite(event.minute)) return event.minute;
  const m = /^(\d{1,2}):(\d{2})/.exec(str(event.time));
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

function parsePeopleLine(line: string, myRoom: string): { total: number; sameRoomAwake: number; sleepers: number } {
  if (!line || /^none\.?$/i.test(line)) return { total: 0, sameRoomAwake: 0, sleepers: 0 };
  const entries = line.replace(/\.$/, "").split(/,\s*(?=[^,]*@)/).map((s) => s.trim()).filter(Boolean);
  let sleepers = 0, sameRoomAwake = 0;
  for (const entry of entries) {
    if (/\basleep\b/i.test(entry)) { sleepers += 1; continue; }
    if (/\bnext to you\b|\bpassing on\b|\bpassing in\b/i.test(entry)) { sameRoomAwake += 1; continue; }
    const loc = /\((?:[^)]*\b(?:at|sitting at)\s+)([^)]+)\)/i.exec(entry)?.[1]?.toLowerCase() ?? "";
    if (!loc || !myRoom || loc.includes(myRoom.toLowerCase())) sameRoomAwake += 1;
  }
  return { total: entries.length, sameRoomAwake, sleepers };
}

function parseWakeRoom(text: string): string {
  const m = /You are in [^.,]+(?:\([^)]*\))?,\s*at (?:the )?([^.,\n]+)/i.exec(text);
  return m?.[1]?.trim().toLowerCase() ?? "";
}

/** Compiles raw world + council records into 5 typed streams (`state`, `sense`, `action`, `mind`, `speech`). */
export function buildBehaviorTrace(input: BehaviorTraceInput): BehaviorTrace {
  const step = finite(input.simSecondsPerTick) && input.simSecondsPerTick > 0 ? input.simSecondsPerTick : undefined;
  const rawEvents = [...rowsOf(input.worldEvents)];
  // First pass: index heard bands by line id so speech events know exact acoustic reception.
  const heardByLine = new Map<string, { clear: number; partial: number; gist: number }>();
  for (const ev of rawEvents) {
    if (ev.kind !== "heard") continue;
    const line = str(ev.line), band = str(ev.band);
    if (!line) continue;
    const stats = heardByLine.get(line) ?? { clear: 0, partial: 0, gist: 0 };
    if (band === "clear") stats.clear += 1;
    else if (band === "partial") stats.partial += 1;
    else if (band === "gist") stats.gist += 1;
    heardByLine.set(line, stats);
  }

  const state: StateEvent[] = [];
  const sense: SenseEvent[] = [];
  const action: ActionEvent[] = [];
  const mind: MindEvent[] = [];
  const speech: SpeechEvent[] = [];

  let day = 0, seconds = 0, seq = 0, firstSec: number | undefined, lastMinute: number | undefined, lastTick: number | undefined, tickBase = 0;
  const agentPlace = new Map<string, string>();
  const agentRoom = new Map<string, string>();
  const agentSpot = new Map<string, string>();
  const agentFirstWake = new Map<string, number>();
  const agentDwell = new Map<string, { t: number; place: string; room: string; spot: string; activity: string }>();
  const lastSense = new Map<string, { sameRoomAwake: number; sleepers: number; peopleLine: string }>();
  const inspectedSections = new Map<string, Set<string>>();
  const lastRoomSpeaker = new Map<string, { agent: string; t: number }>();
  const roomTurnCount = new Map<string, number>();

  const closeDwell = (agent: string, now: number, nextPlace: string, nextRoom: string, nextSpot: string, nextAct: string): void => {
    const prev = agentDwell.get(agent);
    if (prev && now > prev.t && (prev.place !== nextPlace || prev.room !== nextRoom || prev.spot !== nextSpot || prev.activity !== nextAct)) {
      state.push({ t: now, clock: formatClock(now), agent, kind: "dwell", place: prev.place, room: prev.room, spot: prev.spot, activity: prev.activity, dwellSec: Math.round(now - prev.t) });
      agentDwell.set(agent, { t: now, place: nextPlace, room: nextRoom, spot: nextSpot, activity: nextAct });
    } else if (!prev) {
      agentDwell.set(agent, { t: now, place: nextPlace, room: nextRoom, spot: nextSpot, activity: nextAct });
    }
  };

  for (const ev of rawEvents) {
    seq += 1;
    const min = minuteOf(ev);
    if (min !== undefined) {
      if (lastMinute !== undefined && min < lastMinute - 720) day += 86400;
      lastMinute = min;
    }
    const clockBase = min === undefined ? seconds : day + min * 60;
    const tick = finite(ev.tick) ? ev.tick : undefined;
    if (step && tick !== undefined) {
      if (lastTick === undefined || tick <= lastTick) {
        seconds = Math.max(seconds, clockBase, tick * step);
        tickBase = seconds - tick * step;
      } else seconds = Math.max(seconds, tickBase + tick * step);
      lastTick = tick;
    } else seconds = Math.max(seconds, clockBase);
    if (firstSec === undefined) firstSec = seconds;

    const kind = str(ev.kind), agent = str(ev.agent), clock = formatClock(seconds);
    const evPlace = str(ev.place) || agentPlace.get(agent) || "";
    const evSpot = str(ev.spot) || agentSpot.get(agent) || "";
    const evRoom = str(ev.room) || evSpot || agentRoom.get(agent) || "";

    if (kind === "arrive" && agent) {
      const p = str(ev.place);
      agentPlace.set(agent, p);
      agentSpot.delete(agent);
      agentRoom.delete(agent);
      inspectedSections.set(agent, new Set());
      closeDwell(agent, seconds, p, "", "", "arrive");
      state.push({ t: seconds, seq, clock, agent, kind: "arrive", place: p, room: "", spot: "", activity: "arrive", dwellSec: 0 });
    } else if (kind === "spot" && agent) {
      const p = str(ev.place) || agentPlace.get(agent) || "";
      const s = str(ev.spot);
      agentPlace.set(agent, p);
      agentSpot.set(agent, s);
      agentRoom.set(agent, s);
      const seen = inspectedSections.get(agent) ?? new Set<string>();
      seen.add(s.toLowerCase());
      inspectedSections.set(agent, seen);
      closeDwell(agent, seconds, p, s, s, s);
      state.push({ t: seconds, seq, clock, agent, kind: "spot", place: p, room: s, spot: s, activity: s, dwellSec: 0 });
    } else if (kind === "go" && agent) {
      const dest = str(ev.place);
      closeDwell(agent, seconds, dest, "", "", "go");
      state.push({ t: seconds, seq, clock, agent, kind: "go", place: dest, room: "", spot: "", activity: "go", dwellSec: 0 });
    } else if (kind === "encounter" && agent) {
      const withAgent = str(ev.with), where = str(ev.where);
      agentPlace.set(agent, "passing:" + where);
      agentSpot.set(agent, where);
      agentRoom.set(agent, where);
      state.push({ t: seconds, seq, clock, agent, kind: "encounter", place: "passing:" + where, room: where, spot: where, activity: "encounter", dwellSec: 0, withAgent, where });
    } else if ((kind === "wake-up" || kind === "sleep") && agent) {
      state.push({ t: seconds, seq, clock, agent, kind, place: evPlace, room: "bedroom", spot: "bedroom", activity: kind, dwellSec: 0, reason: str(ev.reason) });
    } else if (kind === "dream" && agent) {
      const dream = str(ev.dream), mood = str(ev.mood), kept = ev.remembered === true ? "remembered" : "faded";
      mind.push({ t: seconds, seq, clock, agent, kind: "dream", place: evPlace, winner: mood + "/" + kept, pushesCount: Array.isArray(ev.archetypes) ? ev.archetypes.length : 0, text: dream });
    } else if (kind === "wake" && agent) {
      if (!agentFirstWake.has(agent)) agentFirstWake.set(agent, seconds);
      const text = str(ev.text);
      const parsedRoom = parseWakeRoom(text) || evRoom;
      if (parsedRoom) agentRoom.set(agent, parsedRoom);
      const peopleMatch = /^People:\s*(.+)$/m.exec(text)?.[1]?.trim();
      const thingsMatch = /^Things:\s*(.+)$/m.exec(text)?.[1]?.trim();
      const recallMatch = /Comes to mind:\s*([^\n]+)/i.exec(text)?.[1]?.trim() ?? "";
      const prev = lastSense.get(agent);
      const peopleLine = peopleMatch ?? prev?.peopleLine ?? "";
      const parsedPeople = parsePeopleLine(peopleLine, parsedRoom);
      lastSense.set(agent, { sameRoomAwake: parsedPeople.sameRoomAwake, sleepers: parsedPeople.sleepers, peopleLine });
      sense.push({
        t: seconds, clock, agent, place: evPlace, room: parsedRoom,
        seenPeopleCount: parsedPeople.total, sameRoomAwake: parsedPeople.sameRoomAwake, sleepersPresent: parsedPeople.sleepers,
        seenThingsCount: thingsMatch ? thingsMatch.split(",").length : 0,
        hasRecall: Boolean(recallMatch), recalledText: recallMatch, hasHeard: /\bsaid:\s*[“"]/i.test(text), text,
      });
      if (recallMatch) mind.push({ t: seconds, seq, clock, agent, kind: "recall", place: evPlace, winner: "", pushesCount: 0, text: recallMatch });
    } else if (kind === "verb" && agent) {
      const verb = str(ev.verb), result = str(ev.result);
      const params = ev.params && typeof ev.params === "object" ? ev.params as Record<string, unknown> : {};
      const item = str(params.item) || str(params.thing);
      const to = str(params.to);
      const sec = agentSpot.get(agent) ?? "";
      const seen = inspectedSections.get(agent);
      const inspectedBeforePick = verb !== "take" ? true : Boolean(sec && seen?.has(sec.toLowerCase()));
      action.push({
        t: seconds, seq, clock, agent, verb, place: evPlace, room: evRoom, spot: sec,
        ok: !FAILED_RESULT.test(result), result, item, section: sec, to, amount: 0, inspectedBeforePick,
      });
    } else if (kind === "pick" && agent) {
      const sec = str(ev.section);
      const seen = inspectedSections.get(agent);
      action.push({
        t: seconds, seq, clock, agent, verb: "pick", place: evPlace, room: sec, spot: sec,
        ok: true, result: "picked " + str(ev.item), item: str(ev.item), section: sec, to: "",
        amount: finite(ev.price) ? ev.price : 0, inspectedBeforePick: Boolean(sec && seen?.has(sec.toLowerCase())),
      });
    } else if (kind === "bank" && agent) {
      const actName = str(ev.action);
      const inspected = (inspectedSections.get(agent)?.size ?? 0) > 0;
      action.push({
        t: seconds, seq, clock, agent, verb: "bank", place: evPlace, room: evRoom, spot: evSpot,
        ok: true, result: actName, item: str(ev.item), section: evSpot, to: str(ev.to),
        amount: finite(ev.sum) ? ev.sum : 0, inspectedBeforePick: inspected,
      });
    } else if (kind === "decided" && agent) {
      mind.push({ t: seconds, seq, clock, agent, kind: "decision", place: evPlace, winner: "", pushesCount: 0, text: str(ev.text) });
    } else if ((kind === "say" || kind === "phone" || kind === "post") && agent) {
      const text = str(ev.text);
      if (!text) continue;
      const roomKey = evPlace + "/" + evRoom;
      const prev = lastRoomSpeaker.get(roomKey);
      const replyLagSec = prev && prev.agent !== agent ? Math.round(seconds - prev.t) : -1;
      lastRoomSpeaker.set(roomKey, { agent, t: seconds });
      const turnNo = (roomTurnCount.get(roomKey) ?? 0) + 1;
      roomTurnCount.set(roomKey, turnNo);
      const heard = heardByLine.get(str(ev.line)) ?? { clear: 0, partial: 0, gist: 0 };
      const sensed = lastSense.get(agent);
      const words = (text.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []).length;
      const firstWake = agentFirstWake.get(agent) ?? seconds;
      speech.push({
        t: seconds, seq, clock, agent, kind, place: evPlace, room: evRoom, spot: evSpot,
        volume: str(ev.volume) || "normal", text, words,
        sameRoomAwake: Math.max(sensed?.sameRoomAwake ?? 0, heard.clear + heard.partial),
        sleepersPresent: sensed?.sleepers ?? 0,
        heardClear: heard.clear, heardPartial: heard.partial, heardGist: heard.gist,
        replyLagSec, sinceFirstWakeSec: Math.round(seconds - firstWake),
        isConflict: CONFLICT.test(text), isRobotic: ROBOTIC.test(text),
        isSeedDump: turnNo <= 2 && SEED_DUMP.test(text),
      });
    }
  }
  for (const [agent, prev] of agentDwell) {
    if (seconds > prev.t) {
      state.push({ t: seconds, clock: formatClock(seconds), agent, kind: "dwell", place: prev.place, room: prev.room, spot: prev.spot, activity: prev.activity, dwellSec: Math.round(seconds - prev.t) });
    }
  }
  for (const row of rowsOf(input.councils ?? [])) {
    const agent = str(row.agent);
    if (!agent) continue;
    const min = minuteOf(row);
    const t = min !== undefined ? min * 60 : seconds;
    const pushes = Array.isArray(row.pushes) ? row.pushes.length : 0;
    mind.push({ t, clock: formatClock(t), agent, kind: "council", place: str(row.place), winner: str(row.winner), pushesCount: pushes, text: str(row.said) });
  }
  return {
    durationSec: firstSec === undefined ? 0 : Math.max(0, Math.round(seconds - firstSec)),
    startClock: firstSec === undefined ? "00:00:00" : formatClock(firstSec),
    endClock: formatClock(seconds),
    state, sense, action, mind, speech,
  };
}

/** Renders a Big-Brother-style stage-directed screenplay combining movement, encounters, shelf picks, silences, and speech. */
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
    else if (a.verb === "use" && a.ok && a.item) lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}/${a.room || "-"}] *${a.agent}: ${a.result}*` });
    else if (a.verb === "wait" && a.ok) lines.push({ t: a.t, seq: order, place: a.place, text: `${a.clock} [${a.place}/${a.room || "-"}] *${a.agent} stays quiet*` });
  }
  for (const m of trace.mind) {
    const order = m.seq ?? 0;
    if (m.kind === "recall" && inWindow(m.t, m.place)) {
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}] (memory: ${m.agent} recalls "${m.text.slice(0, 120)}")` });
    } else if (m.kind === "dream" && inWindow(m.t, m.place)) {
      lines.push({ t: m.t, seq: order, place: m.place, text: `${m.clock} [${m.place}/bedroom] (REM dream [${m.winner}]: ${m.agent} — "${m.text.slice(0, 140)}")` });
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

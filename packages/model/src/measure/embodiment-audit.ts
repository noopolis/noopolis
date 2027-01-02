import { householdLocations } from "./household-locations.ts";
import { indoorWalks } from "./indoor-walks.ts";
import { householdSurfaceArea } from "../bundles/place-setup.ts";
import { availableTo } from "./hearing-evidence.ts";
import { formatClock } from "./trace-clock.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan, SpeechEvent, StateEvent } from "./behavior-types.ts";

type Issue = { t: number; clock: string; agent: string; place: string; summary: string };
type Point = Pick<Issue, "clock" | "agent" | "place"> & { t: number; seq?: number };
const homeAreas = new Set(["living room", "bathroom", "bedroom", "kitchen"]);
const same = (a: Point, b: Point) => a.agent === b.agent && a.t === b.t;

/** Frames settle after the tools for a tick. A departure or falling asleep *after* speaking is legitimate. */
export function embodimentAudit(trace: BehaviorTrace) {
  const start = traceStart(trace), end = start + trace.durationSec, step = trace.simSecondsPerTick ?? 1;
  const errors: Issue[] = [], spans = new Map<string, BodySpan[]>(), atTick = new Map<number, StateEvent[]>();
  for (const span of trace.body?.spans ?? []) {
    const list = spans.get(span.agent) ?? [];
    list.push(span);
    spans.set(span.agent, list);
  }
  for (const state of trace.state) {
    if (state.kind === "dwell" || state.kind === "encounter") continue;
    const list = atTick.get(state.t) ?? [];
    list.push(state);
    atTick.set(state.t, list);
  }
  const frame = (agent: string, t: number) => {
    const tick = (t - start) / step;
    return spans.get(agent)?.find(s => s.begin <= tick && s.end > tick);
  };
  const settledLater = (row: Point) => atTick.get(row.t)?.some(s => same(s, row)
    && (s.seq ?? -1) > (row.seq ?? 0) && ["spot", "go", "arrive", "sleep"].includes(s.kind));
  const check = (row: Point, location: string, room: string, kind: "arrival" | "speech" | "hearing" | "transfer") => {
    const body = frame(row.agent, row.t);
    if (!body || settledLater(row)) return false;
    const walking = location.startsWith("passing:");
    const issue = kind !== "arrival" && body.sleeping ? "asleep" :
      walking && body.place ? "stationary in " + body.place :
      !walking && body.place && location && body.place !== location ? "in " + body.place :
      !walking && body.activity === "walking" ? "still walking" :
      kind === "speech" && !walking && room && body.room && room !== body.room && !(room === "doorway" && body.room === "living room")
        ? "in " + body.room : "";
    if (issue) errors.push({ t: row.t, agent: row.agent, clock: row.clock, place: location,
      summary: kind + " at " + [location, room].filter(Boolean).join("/") + " while body was " + issue });
    return true;
  };
  const separatedHearing: (Issue & { earlier: number; speaker: string })[] = [];
  // A movement timestamp alone cannot tell us when an item became reachable.
  // Only enforce durations declared by the simulation and confirmed effects.
  const walks = indoorWalks(trace, []);
  let checked = walks.intervals;
  for (const r of walks.physical) if (r.proven && r.ok) {
    errors.push({ t: r.t, clock: r.clock, agent: r.agent, place: r.place,
      summary: r.kind + " after " + (r.t - r.earlier) + "s of a " + r.travelSec + "s walk to " + r.spot });
  }
  const previous = new Map<string, SpeechEvent>();
  const prompts = new Map<string, { t: number; clock: string; agent: string; place: string }[]>();
  for (const w of trace.sense) for (const line of w.heardLines ?? []) {
    const rows = prompts.get(line) ?? [];
    rows.push(w);
    prompts.set(line, rows);
  }
  for (const line of trace.speech) {
    if (line.kind !== "say") continue;
    if (check(line, line.place, line.room, "speech")) {
      checked++;
      const body = frame(line.agent, line.t);
      if (line.zone && body?.zone && line.zone !== body.zone && line.room === body.room) {
        errors.push({ t: line.t, agent: line.agent, clock: line.clock, place: line.place,
          summary: "speech from " + line.zone + " while body was in " + body.zone });
      }
    }
    const sleeping = new Set<string>();
    for (const [agent, band] of Object.entries(line.heardBy ?? {})) {
      if (band === "pending" && line.t + Math.ceil((line.estimatedSpeechSec ?? 0) / step) * step < end) {
        errors.push({ t: line.t, agent, clock: line.clock, place: line.place, summary: "missing hearing receipt for " + line.line });
      }
      if (band !== "clear" && band !== "partial") continue;
      if (check({ ...line, agent }, line.place, "", "hearing")) checked++;
      // Samples strictly inside the received portion. A listener may sleep after
      // a cut, or either person after the final word on the settlement tick.
      const until = Math.min(end, availableTo(line, agent));
      // Normal-volume speech is not usually clear between home rooms. The
      // recording can lack individual hearing settings, so mark for review.
      if (band === "clear" && line.volume === "normal" && !line.place.startsWith("passing:") && step > 0) {
        for (let t = line.t + step; t < until; t += step) {
          const a = frame(line.agent, t), b = frame(agent, t);
          if (!a || !b || a.sleeping || b.sleeping || a.place !== line.place || b.place !== line.place || a.room === b.room) continue;
          if (![a.room, b.room].every(room => homeAreas.has(room) || room === "open room")) continue;
          separatedHearing.push({ t, earlier: line.t, clock: formatClock(t), speaker: line.agent, agent, place: line.place,
            summary: "clear speech across rooms · " + line.agent + " in " + a.room + " → " + agent + " in " + b.room });
          break;
        }
      }
      for (const person of [line.agent, agent]) {
        if (sleeping.has(person) || until <= line.t + step) continue;
        const span = spans.get(person)?.find(s => s.sleeping && start + s.end * step > line.t + step && start + s.begin * step < until);
        if (!span) continue;
        const t = Math.max(line.t + step, start + span.begin * step);
        errors.push({ t, clock: formatClock(t), agent: person, place: line.place,
          summary: "asleep during " + (person === agent ? "hearing " : "speech ") + line.line });
        sleeping.add(person);
      }
    }
    const prior = previous.get(line.agent);
    if (prior?.estimatedSpeechSec && line.t < prior.t + prior.estimatedSpeechSec) {
      errors.push({ t: line.t, agent: line.agent, clock: line.clock, place: line.place, summary: "speaks again inside own modeled interval" });
    }
    if (line.estimatedSpeechSec && line.line) {
      checked++;
      for (const p of prompts.get(line.line) ?? []) if (p.t < availableTo(line, p.agent)) {
        errors.push({ t: p.t, agent: p.agent, clock: p.clock, place: p.place, summary: "full line in prompt before modeled availability of " + line.line });
      }
    }
    previous.set(line.agent, line);
  }
  // A direct handoff needs both bodies at the offer AND at acceptance. Deposits need only the actor.
  for (const transfer of trace.transfers ?? []) {
    const other = transfer.kind === "hand" ? transfer.to : transfer.kind === "take" ? transfer.from : "";
    if (check(transfer, transfer.place, "", "transfer")) checked++;
    if (!other) {
      const area = homeAreas.has(transfer.spot) ? transfer.spot : householdSurfaceArea(transfer.spot ?? "");
      const actor = frame(transfer.agent, transfer.t), where = actor?.zone ?? actor?.room;
      // Surface names such as "counter" also exist in shops. Home rooms or a
      // household item ID give this check its context. Include ordinary groceries.
      if (area && where && where !== "open room" && area !== where && !settledLater(transfer)
          && (homeAreas.has(where) || /^(?:placed|entry)\//.test(transfer.itemId ?? ""))) {
        errors.push({ t: transfer.t, agent: transfer.agent, clock: transfer.clock, place: transfer.place,
          summary: "transfer at " + transfer.spot + " while body was in " + where });
      }
      continue;
    }
    const partner = { ...transfer, agent: other };
    if (check(partner, transfer.place, "", "transfer")) checked++;
    if (settledLater(transfer) || settledLater(partner)) continue;
    const giver = frame(other, transfer.t), actor = frame(transfer.agent, transfer.t);
    if (giver?.place && giver.place === actor?.place && giver.room && actor.room && giver.room !== actor.room) {
      errors.push({ t: transfer.t, agent: transfer.agent, clock: transfer.clock, place: transfer.place,
        summary: "direct transfer across rooms " + actor.room + " and " + giver.room + " with " + other });
    } else if (giver?.place && giver.place === actor?.place && giver.zone && actor.zone && giver.zone !== actor.zone) {
      errors.push({ t: transfer.t, agent: transfer.agent, clock: transfer.clock, place: transfer.place,
        summary: "direct transfer across areas " + actor.zone + " and " + giver.zone + " with " + other });
    }
  }
  // Prompt and display records mark when the words became available to the
  // mind. A buzz, the arrival of a packet or a queued send is not a display.
  const asleepAt = (row: Point, what: string) => {
    const body = frame(row.agent, row.t);
    if (!body) return;
    if (atTick.get(row.t)?.some(s => s.kind === "sleep" && same(s, row) && (s.seq ?? -1) > (row.seq ?? 0))) return;
    checked++;
    if (body.sleeping && !errors.some(e => same(e, row) && /asleep/.test(e.summary))) {
      errors.push({ agent: row.agent, t: row.t, clock: row.clock, place: row.place || body.place, summary: what + " while asleep" });
    }
  };
  for (const row of trace.sense) asleepAt(row, "received a prompt");
  for (const row of trace.textPresentations ?? []) asleepAt({ ...row, place: "" }, "shown a text");
  for (const row of trace.drafts ?? []) {
    if (row.kind !== "phone-draft") continue;
    asleepAt(row, "started typing");
    // Only a sent message establishes continued entry. A sleeping sender can
    // have a cancelled draft or a completed send still in transit.
    if (step <= 0 || !row.messageId || !trace.speech.some(s => s.kind === "phone" && s.agent === row.agent && s.messageId === row.messageId)) continue;
    const until = Math.min(end, row.t + row.durationSec);
    for (let t = row.t; t < until; t += step) {
      const body = frame(row.agent, t);
      if (!body?.sleeping) continue;
      if (!errors.some(e => e.agent === row.agent && e.t === t && /asleep/.test(e.summary))) {
        errors.push({ agent: row.agent, t, clock: formatClock(t), place: body.place, summary: "asleep during typing of " + row.messageId });
      }
      break;
    }
  }
  // Only completed voluntary commands. A queued text that *arrives* during
  // sleep has no command here. The sleep command itself logs after its effect.
  for (const row of trace.action) {
    if (!row.ok || !row.outcomeSource || (row.outcomeSource === "inferred" && row.result === "You are asleep.")) continue;
    if (row.verb === "use" && /\b(?:fall asleep|lie down for a nap)\b/i.test(row.result)
        && atTick.get(row.t)?.some(s => same(s, row) && s.kind === "sleep")) continue;
    asleepAt(row, "completed " + row.verb);
  }
  const open = new Map<string, StateEvent>();
  const trip = (departure: StateEvent, until: number, status: "arrived" | "rerouted" | "unexpected-arrival" | "censored") => {
    let observedSec = 0, walkingSec = 0, advancingSec = 0, staticSec = 0, longestStaticSec = 0, measuredSec = 0;
    let previousEnd = -1, longestAt = 0, holdReason = "", expectedWaitSec = 0;
    const reviewSec = Math.max(120, step * 3);
    for (const span of spans.get(departure.agent) ?? []) {
      const seconds = Math.min(until, start + step * span.end) - Math.max(departure.t, start + step * span.begin);
      if (seconds <= 0) continue;
      observedSec += seconds;
      const waiting = span.navigation === "waiting" || span.navigation === "full";
      if (span.begin !== previousEnd || !span.progressObserved || span.advancing || span.stationary === false || span.activity !== "walking" || waiting) staticSec = 0;
      previousEnd = span.end;
      if (span.activity !== "walking") continue;
      walkingSec += seconds;
      if (!span.progressObserved) continue;
      measuredSec += seconds;
      if (span.advancing) advancingSec += seconds;
      else if (waiting) expectedWaitSec += seconds;
      else if (span.stationary !== false) staticSec += seconds;
      if (staticSec > longestStaticSec) {
        longestStaticSec = staticSec;
        longestAt = Math.min(until, start + step * span.end) - staticSec;
        holdReason = span.navigation ?? "";
      }
    }
    // A brief yield, transit wait, full venue or missing sample cannot establish a stalled trip.
    const stoppedAtEnd = start + previousEnd * step >= until ? staticSec : 0;
    const unresolved = status === "censored" && stoppedAtEnd >= reviewSec;
    const hold = longestStaticSec >= reviewSec ? { clock: formatClock(longestAt), from: longestAt, seconds: longestStaticSec, reason: holdReason } : null;
    return { agent: departure.agent, clock: departure.clock, hold, unresolved, expectedWaitSec, stoppedAtEnd, from: departure.from ?? "", destination: departure.place, status,
      seconds: until - departure.t, observedSec, walkingSec, measuredSec, advancingSec, longestStaticSec };
  };
  const trips = [];
  for (const row of trace.state) {
    if (row.kind !== "arrive" && row.kind !== "go") continue;
    if (row.kind === "arrive" && check(row, row.place, "", "arrival")) checked++;
    const pending = open.get(row.agent);
    if (pending) {
      const mismatch = row.kind === "arrive" && !!pending.place && !!row.place && pending.place !== row.place;
      const journey = trip(pending, row.t, row.kind === "go" ? "rerouted" : mismatch ? "unexpected-arrival" : "arrived");
      trips.push({ ...journey, ...(row.kind === "arrive" && { arrivedAt: row.place }) });
      if (row.kind === "arrive" && pending.place && row.place) checked++;
      if (mismatch) errors.push({ t: row.t, agent: row.agent, clock: row.clock, place: row.place,
        summary: "arrived at " + row.place + " after last requesting " + pending.place + " at " + pending.clock });
    }
    if (row.kind === "go") open.set(row.agent, row);
    else open.delete(row.agent);
  }
  for (const pending of open.values()) trips.push(trip(pending, end, "censored"));
  const noProgress = trips.filter(t => t.longestStaticSec > 0 && t.advancingSec === 0);
  // No inference for reroutes, uncompleted journeys or cases whose entire motion can fit between samples.
  const unseenTravel = trips.filter(t => t.status === "arrived" && t.from && t.destination && t.from !== t.destination
    && t.seconds > step && t.observedSec === t.seconds && t.walkingSec === 0);
  return { checked, errors, locations: householdLocations(trace, frame, atTick), separatedHearing, trips, noProgress, unseenTravel, stalls: trips.filter(t => t.hold) };
}

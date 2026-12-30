// Evidence and counters stay visible independently of rule weights or a judge's opinion.
import { activityEvidence, ATTEMPT_VERBS, awakeIdleGaps, bodyCoverage, traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SenseEvent } from "./behavior-types.ts";
import { speechContinuity, transferEvidence } from "./interaction-continuity.ts";
import { compareOnsets } from "./onset-comparison.ts";
import { speakerSwitches, summarizeTiming, switchLoad } from "./conversation-timing.ts";

function byAgent<T extends { agent: string }>(rows: T[]) {
  const result = new Map<string, T[]>();
  for (const entry of rows) {
    const list = result.get(entry.agent) ?? [];
    list.push(entry);
    result.set(entry.agent, list);
  }
  return result;
}

type At = { t: number; seq?: number };
const later = (a: At, b: At) => a.t > b.t || (a.t === b.t && (a.seq ?? 0) > (b.seq ?? 0));
const minute = (sec: number) => Math.floor(sec / 60);

/** Track perception through an actual prompt. A response is optional. No inference from the next speaker. */
export function questionDelivery(trace: BehaviorTrace) {
  const wakes = byAgent(trace.sense), speech = byAgent(trace.speech);
  const decisions = byAgent(trace.mind.filter(t => t.kind === "decision"));
  const end = traceStart(trace) + trace.durationSec;
  return trace.speech.flatMap(line => {
    if (line.kind !== "say" || !/[?¿？]/u.test(line.text)) return [];
    return (line.to ? [line.to] : line.called ?? []).map(person => {
      const id = line.line, band = line.heardBy?.[person];
      const turns = wakes.get(person) ?? [];
      const next = turns.find(t => later(t, line));
      const delivered = id ? turns.find(t => later(t, line) && t.heardLines?.includes(id)) : undefined;
      const status = !id ? "unknown" : !band || band === "gist" ? "not-intelligible"
        : delivered ? "presented" : !next ? "no-later-wake" : !next.heardLines ? "unknown" : "omitted";
      const nextWake = delivered && turns.find(t => later(t, delivered));
      const decision = delivered && decisions.get(person)?.find(d => later(d, delivered) && (!nextWake || later(nextWake, d))
        && (delivered.beat === undefined || d.beat === delivered.beat));
      const during = delivered && decision ? speech.get(person)?.filter(s => s.kind === "say" && later(s, delivered)
        && later(decision, s) && s.place === line.place && s.room === line.room) ?? [] : [];
      const spoken = during[0], back = during.find(s => s.to === line.agent);
      return { agent: line.agent, to: person, via: line.to ? "explicit" : "called", clock: line.clock, place: line.place,
        line: id ?? "", heard: band ?? null, status, firstPrompt: delivered ? delivered === next : null,
        presentedAfterSec: delivered ? delivered.t - line.t : null, turnOutcome: decision?.outcome ?? null,
        speechDuringTurnSec: spoken ? spoken.t - line.t : null,
        nextAddressBackSec: back ? back.t - line.t : null, followUpSec: end - line.t };
    });
  });
}

export function decisionEvidence(trace: BehaviorTrace) {
  const decisions = byAgent(trace.mind.filter(row => row.kind === "decision"));
  const actions = byAgent(trace.action);
  const used = new Set<At>();
  const wakes = byAgent(trace.sense);
  return trace.sense.map(wake => {
    const next = wakes.get(wake.agent)?.find(t => later(t, wake));
    const decision = decisions.get(wake.agent)?.find(d => !used.has(d) && later(d, wake) && (!next || later(next, d))
      && (wake.beat === undefined || d.beat === wake.beat));
    if (decision) used.add(decision);
    const verbs = actions.get(wake.agent)?.filter(a => later(a, wake) && decision && later(decision, a)
      && a.verb !== "pick" && a.verb !== "bank") ?? [];
    const outcome = decision?.outcome || (!decision ? "missing" : verbs.some(a => a.ok && a.verb !== "wait") ? "acted"
      : verbs.some(a => a.ok && a.verb === "wait") ? "wait" : verbs.length ? "refused" : !decision.text ? "empty" : "unknown");
    return { agent: wake.agent, clock: wake.clock, place: wake.place, outcome, explicit: !!decision?.outcome, verbs: verbs.length };
  });
}

export function conversationEvidence(trace: BehaviorTrace) {
  const spoken = trace.speech.filter(s => s.kind === "say");
  const timed = spoken.filter(s => s.place && (s.room || s.spot));
  const bodies = byAgent(trace.body?.spans ?? []);
  const step = trace.simSecondsPerTick;
  function present(agent: string, room: string, begin: number, end: number) {
    if (!step || !bodies.has(agent)) return null;
    const from = (begin - traceStart(trace)) / step, to = (end - traceStart(trace)) / step;
    let through = from;
    for (const span of bodies.get(agent) ?? []) {
      if (span.end <= from || span.begin > to) continue;
      if (span.begin > through) return null;
      if (!span.room) return span.place ? null : false;
      if ([span.place, span.room].join("/") !== room || span.sleeping) return false;
      through = span.end;
    }
    return through > to ? true : null;
  }
  const switches = speakerSwitches(timed.map(s => ({
    room: [s.place, s.room || s.spot].join("/"), speaker: s.agent, start: s.t, words: s.words,
    ...(s.endSec !== undefined && { end: s.endSec }),
  }))).map(s => {
    const both = [s.previous, s.speaker].map(agent => present(agent, s.room, s.start - s.onset, s.start));
    return { ...s, continuousPresence: both.includes(false) ? false : both.includes(null) ? null : true };
  });
  const continuous = switches.filter(s => s.continuousPresence).map(s => s.onset);
  const signed = switches.flatMap(s => s.gap === undefined ? [] : [s.gap]);
  return {
    ...speechContinuity(trace),
    utterances: spoken.length, missingLocation: spoken.length - timed.length,
    words: summarizeTiming(spoken.map(s => s.words)), resolutionSec: trace.simSecondsPerTick ?? null, endsRecorded: timed.filter(s => s.endSec !== undefined).length,
    onsetSec: summarizeTiming(switches.map(s => s.onset)), signedGapSec: summarizeTiming(signed),
    continuousOnsetSec: summarizeTiming(continuous),
    byLength: switchLoad(switches),
    referenceOnsets: compareOnsets(switches.map(s => s.onset), step),
    switches, questions: questionDelivery(trace),
  };
}

function scheduleConflicts(wakes: SenseEvent[]) {
  // Historic prompts sometimes told a mind it was already doing a scheduled activity in another room.
  return wakes.flatMap(w => {
    const role = /Your role here: ([^\n]+?)\)\./i.exec(w.text)?.[1];
    const room = role && /, at (?:the )?(bedroom|bathroom|kitchen|living room)\b/i.exec(role)?.[1];
    if (!room || !role || !/kitchen table/i.test(role) || room === "kitchen") return [];
    return [{ agent: w.agent, clock: w.clock, place: w.place, summary: role }];
  });
}

function tally(entries: string[]) {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry, (counts.get(entry) ?? 0) + 1);
  return Object.fromEntries(counts);
}

/** Contiguous one-minute windows include quiet starts and tails, even with no logged events. */
export function minuteAudit(trace: BehaviorTrace) {
  const start = traceStart(trace);
  const rows = Array.from({ length: Math.max(1, Math.ceil(trace.durationSec / 60)) }, (_, i) => ({
    fromSec: i * 60, seconds: Math.min(60, trace.durationSec - i * 60),
    utterances: 0, wakes: 0, refused: 0, moves: 0, tasksStarted: 0, tasksEnded: 0,
  }));
  const at = (t: number) => rows[Math.min(rows.length - 1, Math.max(0, minute(t - start)))];
  for (const s of trace.speech) { const row = at(s.t); if (row && s.kind === "say") row.utterances++; }
  for (const s of trace.sense) { const row = at(s.t); if (row) row.wakes++; }
  for (const a of trace.action) { const row = at(a.t); if (row && !a.ok) row.refused++; }
  for (const s of trace.state) {
    const row = at(s.t);
    if (row && !s.initial && (s.kind === "go" || s.kind === "spot")) row.moves++;
  }
  for (const s of trace.tasks ?? []) {
    const row = at(s.t);
    if (row) { if (s.kind === "start") row.tasksStarted++; else row.tasksEnded++; }
  }
  return rows;
}

export function auditBehavior(trace: BehaviorTrace) {
  const turns = decisionEvidence(trace), tasks = activityEvidence(trace);
  const coverage = bodyCoverage(trace);
  const waits = byAgent(trace.action.filter(a => a.verb === "wait" && a.ok));
  const gaps = awakeIdleGaps(trace).map(gap => {
    const marks = waits.get(gap.agent)?.filter(w => w.t >= gap.fromSec && w.t < gap.fromSec + gap.seconds) ?? [];
    return { ...gap, intentionalWaits: marks.length, reasons: tally(marks.map(w => w.reason || "(unspecified)")) };
  });
  const attempted = trace.action.filter(a => ATTEMPT_VERBS.has(a.verb));
  const conversation = conversationEvidence(trace), body = trace.body;
  const deliberations = trace.mind.filter(m => m.kind === "deliberation");
  return {
    durationSec: trace.durationSec,
    minutes: minuteAudit(trace),
    conversation,
    transfers: transferEvidence(trace),
    questions: tally(conversation.questions.map(q => q.status)),
    decisions: {
      total: turns.length, explicit: turns.filter(t => t.explicit).length, outcomes: tally(turns.map(t => t.outcome)),
      unresolved: turns.filter(t => ["missing", "empty", "unknown", "no-action"].includes(t.outcome)),
      deliberations: tally(deliberations.map(d => d.mode ?? "unknown")),
    },
    activity: {
      frames: body?.frames ?? null,
      expectedFrames: coverage.ticks, cast: coverage.cast, incompleteActors: coverage.incomplete,
      tasks: tasks.records, outcomes: tally(tasks.records.map(t => t.status)), errors: tasks.errors,
      longestUnobserved: gaps, scheduleConflicts: scheduleConflicts(trace.sense),
    },
    actions: {
      attempted: attempted.length, inferred: attempted.filter(a => a.outcomeSource !== "explicit").length,
      refused: trace.action.filter(a => !a.ok).map(a => ({
        agent: a.agent, clock: a.clock, verb: a.verb, item: a.item, result: a.result, source: a.outcomeSource,
      })),
    },
  };
}
export type BehaviorAudit = ReturnType<typeof auditBehavior>;

/** A quiet run is valid but may lack the observations required for a social evaluation. */
export function interactionEvidence(trace: BehaviorTrace, audit: BehaviorAudit) {
  const { decisions, activity, questions, conversation } = audit;
  const observedExchange = trace.speech.some(s => s.kind === "say" && Object.entries(s.heardBy ?? {})
    .some(([person, band]) => person !== s.agent && (band === "clear" || band === "partial")));
  const closed = activity.tasks.some(t => !!t.taskId && (t.status === "completed" || t.status === "interrupted"));
  const missing = [
    ...(!decisions.total || decisions.total !== decisions.explicit ? ["decision outcomes"] : []),
    ...(activity.outcomes.unverified ? ["task boundaries"] : []),
    ...(activity.outcomes.censored && !closed ? ["observable task endings"] : []),
    ...(questions.unknown ? ["question delivery"] : []),
    ...(!observedExchange ? ["audible interaction"] : []),
    ...(conversation.missingLocation ? ["speech locations"] : []),
    ...(activity.expectedFrames === null || activity.frames !== activity.expectedFrames || !activity.cast ? ["body frames"]
      : activity.incompleteActors.length ? ["actor coverage"] : []),
    ...(activity.frames && activity.tasks.some(t => t.taskId && t.depictedSec !== t.expectedSec) ? ["task depiction"] : []),
  ];
  return missing;
}

import { bedRises } from "./bed-rises.ts";
import { walkingPairs } from "./walking-pairs.ts";
import { tripResults } from "./trip-results.ts";
import { handlingRounds } from "./handling-rounds.ts";
import { personalTransfers } from "./personal-transfers.ts";
import { immediateRetries } from "./immediate-retries.ts";
import { plansAfterWork } from "./plans-after-work.ts";
import { speechOverlap } from "./speech-overlap.ts";
import { sharedEvidence } from "./shared-wording.ts";
import { pairedEvidence } from "./paired-repetition.ts";
import { repeatedWork } from "./repeated-work.ts";
import { repeatedPhrases } from "./phrase-reuse.ts";
import { workSessions } from "./work-sessions.ts";
import { drinkReadiness } from "./drink-readiness.ts";
import { shelfSequence } from "./shelf-sequence.ts";
import { passingHearing } from "./passing-hearing.ts";
import { shoppingVariants } from "./shopping-variants.ts";
import { beforeCheckout, shoppingFollowup } from "./shopping-followup.ts";
import { householdTiming } from "./household-timing.ts";
import { answerContext } from "./answer-context.ts";
import { returnedItems } from "./returned-items.ts";
import { headingHome, reportedMeals } from "./situation-claims.ts";
import { homeArrivals } from "./home-arrivals.ts";
import { speechSegments } from "./middle-sensitivity.ts";
import { arrivalDecisions, indoorApproaches, offersDuringApproach } from "./indoor-approaches.ts";
import { afterMeals } from "./after-meals.ts";
import { visitorPauses } from "./visitor-pauses.ts";
import { wordAccess } from "./word-access.ts";
import { equipmentWaits } from "./equipment-waits.ts";
import { indoorWalks } from "./indoor-walks.ts";
import { middleTurns } from "./middle-turns.ts";
import { bodyCoverage } from "./body-intervals.ts";
import { actionResolution } from "./lookup-evidence.ts";
import { afterDrinks } from "./after-drinks.ts";
import { counterReceipts } from "./counter-receipts.ts";
import { renewedQuestions, textRevisits } from "./renewed-questions.ts";
import { phoneAccess } from "./phone-access.ts";
import { familyAddress } from "./family-address.ts";
import { namedListeners } from "./named-listeners.ts";
import { conversationPauses } from "./conversation-pauses.ts";
import { decisionPauses } from "./decision-pauses.ts";
import { overheardAddress } from "./overheard-address.ts";
import { roomSpeech } from "./room-speech.ts";
import { repeatedOpenings } from "./repeated-openings.ts";
import { exchangeEvidence } from "./repeated-exchanges.ts";
import { waitClocks } from "./wait-clocks.ts";
import { repeatedDetails } from "./spoken-details.ts";
import { checkoutWindows } from "./checkout-windows.ts";
import { householdPairs, householdPresence } from "./household-presence.ts";
import { roomCrossings } from "./room-crossings.ts";
import { publicSound } from "./public-sound.ts";
import { sharedReplies } from "./shared-replies.ts";
import { speechRhythm } from "./speech-rhythm.ts";
import { doorstepAccounts, groceryMentions, receivedCosts } from "./errand-evidence.ts";
import { mediaReferences, outgoingMedia } from "./media-references.ts";
import { submittedSpeech } from "./input-wording.ts";
import { questionAccess } from "./question-access.ts";
import { questionWindows } from "./question-windows.ts";
import { checkoutEvidence } from "./checkout-evidence.ts";
// Evidence and counters stay visible independently of rule weights or a judge's opinion.
import { availableTo, beforeReceipt, promptEvidence } from "./hearing-evidence.ts";
import { textEvidence } from "./text-evidence.ts";
import { portionEvidence } from "./portion-evidence.ts";
import { repeatShopping } from "./pantry-retrieval.ts";
import { pantryPickups, storageEvidence } from "./storage-evidence.ts";
import { presentedGroceries, shoppingRequests } from "./shopping-requests.ts";
import { fixtureOverlap } from "./fixture-overlap.ts";
import { handoffContext } from "./handoff-context.ts";
import { itemRequests } from "./item-requests.ts";
import { followItems } from "./item-follow-through.ts";
import { actionRecovery } from "./action-recovery.ts";
import { activityEvidence, ATTEMPT_VERBS, awakeIdleGaps, traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SenseEvent } from "./behavior-types.ts";
import { reviewOpportunities } from "./interaction-review.ts";
import { taskDurations } from "./task-durations.ts";
import { sharedMeals } from "./shared-meals.ts";
import { taskConversation } from "./task-conversation.ts";
import { embodimentAudit } from "./embodiment-audit.ts";
import { reciprocalTurns, speechContinuity, transferEvidence } from "./interaction-continuity.ts";
import { compareOnsets, compareTurnLengths } from "./onset-comparison.ts";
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
export function addressedDelivery(trace: BehaviorTrace, content = promptEvidence(trace)) {
  const receipts = new Map(content.rows.map(r => [JSON.stringify([r.agent, r.seq, r.t, r.line]), r.status]));
  const wakes = byAgent(trace.sense), speech = byAgent(trace.speech);
  const decisions = byAgent(trace.mind.filter(t => t.kind === "decision"));
  const end = traceStart(trace) + trace.durationSec;
  return trace.speech.flatMap(line => {
    if (line.kind !== "say") return [];
    const people = new Set(line.to ? [line.to, ...(line.called ?? [])] : line.called);
    return [...people].map(person => {
      const id = line.line, band = line.heardBy?.[person];
      const turns = wakes.get(person) ?? [];
      const available = availableTo(line, person);
      const next = turns.find(t => later(t, line) && t.t >= available && !beforeReceipt(t, line));
      const delivered = id ? turns.find(t => later(t, line) && t.heardLines?.includes(id)) : undefined;
      const words = delivered && receipts.get(JSON.stringify([person, delivered.seq, delivered.t, id]));
      const status = band === "pending" ? "no-later-wake" : !id || band === "unknown" || words === "unknown" ? "unknown" : !band || band === "gist" ? "not-intelligible"
        : words === "mismatch" || words === "unsupported" ? "wrong-content"
        : delivered ? "presented" : !next ? "no-later-wake" : !next.heardLines ? "unknown" : "omitted";
      const verified = status === "presented" ? delivered : undefined;
      const nextWake = verified && turns.find(t => later(t, verified));
      const decision = verified && decisions.get(person)?.find(d => later(d, verified) && (!nextWake || later(nextWake, d))
        && (verified.beat === undefined || d.beat === verified.beat));
      const during = verified && decision ? speech.get(person)?.filter(s => s.kind === "say" && later(s, verified)
        && later(decision, s)) ?? [] : [];
      const spoken = during[0], back = during.find(s => s.to === line.agent || s.called?.includes(line.agent));
      const followUpSec = end - line.t;
      const step = trace.simSecondsPerTick ?? 1;
      const firstTick = line.t + Math.max(1, Math.ceil((available - line.t) / step)) * step;
      const received = line.receipts?.[person]?.receivedAfterSec;
      const censored = status === "no-later-wake" && (end <= firstTick || received !== undefined && end <= line.t + received + step);
      const completion = verified && trace.tasks?.some(t => t.agent === person && t.t === verified.t && t.kind === "completed");
      return { agent: line.agent, to: person, question: /[?¿？]/u.test(line.text), via: line.to === person ? "explicit" : "called", clock: line.clock, place: line.place,
        line: id ?? "", heard: band ?? null, content: words ?? null, status, firstPrompt: verified ? verified === next : null,
        presentedAfterSec: verified ? verified.t - line.t : null, turnOutcome: decision?.outcome ?? null,
        speechDuringTurnSec: spoken ? spoken.t - line.t : null,
        nextAddressBackSec: back ? back.t - line.t : null, heardBack: (back ?? spoken)?.heardBy?.[line.agent] ?? null,
        sameLocation: spoken ? spoken.place === line.place && spoken.room === line.room : null,
        taskFinishedAtPrompt: completion ?? null, followUpSec, censored };
    });
  });
}

export function questionDelivery(trace: BehaviorTrace) {
  return addressedDelivery(trace).filter(q => q.question);
}

export function decisionEvidence(trace: BehaviorTrace) {
  const decisions = byAgent(trace.mind.filter(row => row.kind === "decision"));
  const actions = byAgent(trace.action);
  const used = new Set<At>();
  const wakes = byAgent(trace.sense);
  const turns = trace.sense.map(wake => {
    const next = wakes.get(wake.agent)?.find(t => later(t, wake));
    const decision = decisions.get(wake.agent)?.find(d => !used.has(d) && later(d, wake) && (!next || later(next, d))
      && (wake.beat === undefined || d.beat === wake.beat));
    if (decision) used.add(decision);
    const verbs = actions.get(wake.agent)?.filter(a => later(a, wake) && decision && later(decision, a)
      && (ATTEMPT_VERBS.has(a.verb) || ["read", "wait", "leave"].includes(a.verb))) ?? [];
    const { outcome: choice, legacy, conflict, lookup } = actionResolution(verbs);
    const observed = !decision ? "missing" : verbs.length ? choice : !decision.text ? "empty" : "unknown";
    const stated = decision?.outcome;
    const mismatch = stated && (verbs.length || !["empty", "no-action"].includes(stated))
      && stated !== observed && !(legacy && stated === "acted");
    const outcome = stated === "error" ? "error" : conflict || mismatch ? "inconsistent"
      : verbs.length ? observed : stated || observed;
    const reads = lookup && { ...lookup, heardLines: wake.heardLines ?? [], recorded: stated || null };
    return { agent: wake.agent, t: wake.t, clock: wake.clock, place: wake.place, outcome, explicit: !!stated, verbs: verbs.length, reads };
  });
  // Building the prompt itself can fail. An explicit outcome without a matching wake must remain visible.
  for (const rows of decisions.values()) for (const d of rows) {
    if (!used.has(d) && d.outcome) turns.push({ agent: d.agent, t: d.t, clock: d.clock, place: d.place,
      outcome: d.outcome === "error" ? "error" : "inconsistent", explicit: true, verbs: 0, reads: null });
  }
  return turns;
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
  const promptTurns = byAgent(trace.sense);
  const ended = byAgent(trace.mind.filter(m => m.kind === "decision"));
  const ids = new Set<string>(), ambiguous = new Set<string>();
  for (const s of spoken) if (s.line) { if (ids.has(s.line)) ambiguous.add(s.line); ids.add(s.line); }
  const wakeByLine = new Map(timed.flatMap(s => {
    const wake = promptTurns.get(s.agent)?.findLast(w => later(s, w));
    if (!s.line || ambiguous.has(s.line) || !wake || ended.get(s.agent)?.some(d => later(d, wake) && later(s, d))) return [];
    return [[s.line, wake] as const];
  }));
  const lines = new Map(timed.map(s => [s.line, s]));
  const segments = speechSegments(timed);
  const prompts = promptEvidence(trace);
  const verified = new Set(prompts.rows.filter(r => r.status === "verified").map(r => JSON.stringify([r.agent, r.seq, r.t, r.line])));
  // Each decision may be acting on an earlier line, including one followed by
  // other speakers. A verified input establishes access, never the reason for a reply.
  const promptLinks = timed.flatMap(s => {
    const w = s.line && wakeByLine.get(s.line);
    if (!s.line || s.seq === undefined || !w || !w.heardLines || w.seq === undefined) return [];
    const inputs = [...new Set(w.heardLines)].filter(id => {
      const source = lines.get(id);
      return !ambiguous.has(id) && source && later(w, source) && source.agent !== s.agent
        && !source.receipts?.[s.agent]?.invalid && w.t >= availableTo(source, s.agent)
        && verified.has(JSON.stringify([s.agent, w.seq, w.t, id]));
    });
    return [{ agent: s.agent, seq: s.seq, line: s.line, t: s.t, clock: s.clock, promptAt: w.clock, inputs }];
  });
  const linkedInputs = new Map(promptLinks.map(row => [row.line, row.inputs]));
  const switches = speakerSwitches(segments).map(s => {
    const both = [s.previous, s.speaker].map(agent => present(agent, s.room, s.start - s.onset, s.start));
    const promptLinked = s.previousId && s.id ? linkedInputs.get(s.id)?.includes(s.previousId) ?? null : null;
    const heard = s.previousId ? lines.get(s.previousId)?.heardBy?.[s.speaker] ?? null : null;
    return { ...s, heard, promptLinked, continuousPresence: both.includes(false) ? false : both.includes(null) ? null : true };
  });
  const continuous = switches.filter(s => s.continuousPresence).map(s => s.onset);
  const linked = switches.filter(s => s.promptLinked);
  const directed = addressedDelivery(trace, prompts);
  const signed = switches.flatMap(s => s.gap === undefined ? [] : [s.gap]);
  return {
    passingHearing: passingHearing(trace),
    answerContext: answerContext(trace, prompts, linkedInputs), repeatedOpenings: repeatedOpenings(trace, prompts, linkedInputs),
    prompts, promptLinks, wordAccess: wordAccess(trace, prompts), sharedReplies: sharedReplies(trace, timed, wakeByLine), rhythm: speechRhythm(segments, trace.simSecondsPerTick ?? null, linkedInputs), duringTasks: taskConversation(trace, prompts),
    middleTurns: [null, 6].map(join => middleTurns(segments, join, linkedInputs)),
    lengthProfiles: compareTurnLengths(segments.filter(s => s.words > 0), step),
    sharedWording: sharedEvidence(trace, prompts), speechOverlap: speechOverlap(spoken, wakeByLine, linkedInputs),
    repeatedWork: repeatedWork(trace, prompts),
    ...pairedEvidence(trace, prompts), repeatedPhrases: repeatedPhrases(trace, prompts), ...speechContinuity(trace, linkedInputs), reciprocal: reciprocalTurns(trace),
    utterances: spoken.length, missingLocation: spoken.length - timed.length,
    words: summarizeTiming(spoken.map(s => s.words)), resolutionSec: trace.simSecondsPerTick ?? null, endsRecorded: timed.filter(s => s.endSec !== undefined).length,
    onsetSec: summarizeTiming(switches.map(s => s.onset)), signedGapSec: summarizeTiming(signed),
    continuousOnsetSec: summarizeTiming(continuous),
    promptLinkedOnsetSec: summarizeTiming(linked.map(s => s.onset)),
    promptLinkedByLength: switchLoad(linked),
    continuousReferenceOnsets: compareOnsets(continuous, step),
    byLength: switchLoad(switches),
    referenceOnsets: compareOnsets(switches.map(s => s.onset), step),
    questionAccess: questionAccess(trace, prompts), submittedSpeech: submittedSpeech(spoken),
    switches, directed, questions: directed.filter(q => q.question), questionWindows: questionWindows(trace, directed),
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

export function tally(entries: string[]) {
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

export function auditBehavior(input: BehaviorTrace) {
  const coverage = bodyCoverage(input), trace = coverage.trace;
  const turns = decisionEvidence(trace), tasks = activityEvidence(trace);
  const waits = byAgent(trace.action.filter(a => a.verb === "wait" && a.ok));
  const approaches = indoorApproaches(trace), walking = approaches.flatMap(r => r.windows);
  const gaps = awakeIdleGaps(trace).map(gap => {
    const marks = waits.get(gap.agent)?.filter(w => w.t >= gap.fromSec && w.t < gap.fromSec + gap.seconds) ?? [];
    const approachSec = walking.reduce((n, w) => w.agent === gap.agent ? n +
      Math.max(0, Math.min(gap.fromSec + gap.seconds, w.until) - Math.max(gap.fromSec, w.t)) : n, 0);
    return { ...gap, approachSec, intentionalWaits: marks.length, reasons: tally(marks.map(w => w.reason || "(unspecified)")) };
  });
  const attempted = trace.action.filter(a => ATTEMPT_VERBS.has(a.verb));
  // Only verb results have an outcome source. A separate pick, payment
  // or deposit event can describe the effect of that very same command.
  const commands = (source: "explicit" | "inferred") => {
    const rows = trace.action.filter(a => a.outcomeSource === source);
    return { total: rows.length, refused: rows.filter(a => !a.ok).length };
  };
  const conversation = conversationEvidence(trace), body = trace.body;
  const deliberations = trace.mind.filter(m => m.kind === "deliberation");
  const storage = storageEvidence(trace), retrieved = pantryPickups(storage);
  const transfers = transferEvidence(trace, retrieved), texts = textEvidence(trace);
  const itemHistory = followItems(trace, transfers.records, retrieved), checkout = checkoutEvidence(trace);
  const context = handoffContext(trace, transfers), pauses = decisionPauses(trace);
  const available = presentedGroceries(trace, conversation.directed, texts);
  return {
    durationSec: trace.durationSec,
    minutes: minuteAudit(trace),
    conversation,
    review: { ...reviewOpportunities(trace), plansAfterWork: plansAfterWork(trace, tasks), drinkReadiness: drinkReadiness(trace, tasks.errors), repeatShopping: repeatShopping(trace, itemHistory), afterMeals: afterMeals(trace, tasks, conversation.directed), indoorWalks: {
      ...indoorWalks(trace, conversation.directed), approaches, decisions: arrivalDecisions(approaches, trace), offers: offersDuringApproach(approaches, context) },
      lookups: turns.flatMap(r => r.reads ? [{ agent: r.agent, t: r.t, clock: r.clock, outcome: r.outcome, ...r.reads }] : []), decisionPauses: pauses, visitorPauses: visitorPauses(trace), mediaReferences: mediaReferences(trace, texts),
      conversationPauses: conversationPauses(trace, conversation.prompts),
      shelfSequence: shelfSequence(trace, conversation.prompts),
      shoppingVariants: shoppingVariants(trace, conversation.answerContext.verifiedReplies, available, checkout),
      beforeCheckout: beforeCheckout(available, checkout), shoppingFollowup: shoppingFollowup(trace, conversation.answerContext.verifiedReplies, available, checkout),
      outgoingMedia: outgoingMedia(trace, texts), shoppingRequests: shoppingRequests(trace, itemHistory, available),
      familyAddress: familyAddress(trace), phoneAccess: phoneAccess(trace),
      namedListeners: namedListeners(trace, conversation.prompts), roomSpeech: roomSpeech(trace, conversation.prompts), overheard: overheardAddress(trace, conversation.prompts),
      renewedQuestions: renewedQuestions(trace, conversation.prompts, texts), textRevisits: textRevisits(trace, texts), repeatedExchanges: exchangeEvidence(trace, conversation.prompts),
      repeatedDetails: repeatedDetails(trace, conversation.prompts), waitClocks: waitClocks(trace), equipmentWaits: equipmentWaits(trace), drinks: afterDrinks(trace),
      counterReceipts: counterReceipts(trace), checkoutWindows: checkoutWindows(trace, checkout, pauses), groceryMentions: groceryMentions(trace, itemHistory, transfers, available),
      reportedMeals: reportedMeals(trace),
      householdTiming: householdTiming(trace, conversation.prompts), homeArrivals: homeArrivals(trace), headingHome: headingHome(trace), households: householdPresence(trace), householdPairs: householdPairs(trace, approaches), rooms: roomCrossings(trace), publicSound: publicSound(trace, tasks),
      doorstepAccounts: doorstepAccounts(trace, transfers), receivedCosts: receivedCosts(trace, itemHistory, transfers, checkout),
      handoffContext: context, returnedItems: returnedItems(trace, transfers, conversation.prompts), fixtures: fixtureOverlap(trace, tasks),
      itemRequests: itemRequests(trace, transfers, conversation.directed) },
    texts, checkout,
    transfers, storage, portions: portionEvidence(trace, tasks.errors), itemHistory,
    embodiment: embodimentAudit(trace),
    directed: tally(conversation.directed.map(d => d.status)),
    questions: tally(conversation.questions.map(q => q.status)),
    decisions: {
      reconsidered: trace.mind.filter(m => m.kind === "decision" && m.reconsidered).length,
      total: turns.length, explicit: turns.filter(t => t.explicit).length, outcomes: tally(turns.map(t => t.outcome)),
      unresolved: turns.filter(t => ["missing", "error", "empty", "unknown", "no-action", "inconsistent"].includes(t.outcome)),
      deliberations: tally(deliberations.map(d => d.mode ?? "unknown")),
      reflections: tally(deliberations.map(d => d.reflection ?? "unknown")),
      fallbacks: deliberations.filter(d => d.reflection === "fallback").map(({ agent, clock, t }) => ({ agent, clock, t })),
    },
    activity: {
      workSessions: workSessions(trace, tasks), durations: taskDurations(tasks), meals: sharedMeals(trace), timing: tally(tasks.records.map(t => t.timing ?? "unrecorded")),
      frames: body?.frames ?? null,
      expectedFrames: coverage.ticks, cast: coverage.cast, incompleteActors: coverage.incomplete,
      tasks: tasks.records, typing: tasks.typing, handling: tasks.handling, orphanTaskIds: tasks.orphanTaskIds, outcomes: tally(tasks.records.map(t => t.status)), errors: tasks.errors,
      longestUnobserved: gaps, scheduleConflicts: scheduleConflicts(trace.sense),
    },
    actions: {
      handlingRounds: handlingRounds(trace), walkingPairs: walkingPairs(trace),
      trips: tripResults(trace.trips), bedRises: bedRises(trace.bedRises), immediateRetries: immediateRetries(trace), personalTransfers: personalTransfers(trace),
      commands: { explicit: commands("explicit"), inferred: commands("inferred") }, recovery: actionRecovery(trace),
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
    ...(activity.outcomes.unverified || activity.orphanTaskIds.length ? ["task boundaries"] : []),
    ...(activity.outcomes.censored && !closed ? ["observable task endings"] : []),
    ...(conversation.prompts.unknown ? ["prompt wording"] : []),
    ...(conversation.normalHearing.unknown ? ["word-level hearing"] : []),
    ...(questions.unknown ? ["question delivery"] : []),
    ...(conversation.directed.some(d => d.status === "unknown" && !d.question) ? ["other addressed speech"] : []),
    ...(conversation.directed.some(d => d.status === "no-later-wake" && !d.censored) ? ["listener attention after address"] : []),
    ...(audit.embodiment.noProgress.length ? ["travel progress"] : []),
    ...(audit.embodiment.stalls.some(t => t.unresolved) ? ["progress after prolonged stop"] : []),
    ...(audit.embodiment.unseenTravel.length ? ["travel depiction"] : []),
    ...(audit.transfers.portable.books.some(r => !r.recorded) ? ["book identity"] : []),
    ...(audit.transfers.portable.devices.some(r => !r.recorded) ? ["laptop identity"] : []),
    ...(audit.transfers.portable.supplies.some(r => !r.recorded) ? ["cutting material identity"] : []),
    ...(!observedExchange ? ["audible interaction"] : []),
    ...(conversation.missingLocation ? ["speech locations"] : []),
    ...(activity.expectedFrames === null || activity.frames !== activity.expectedFrames || !activity.cast ? ["body frames"]
      : activity.incompleteActors.length ? ["actor coverage"] : []),
    ...(activity.frames && activity.tasks.some(t => t.taskId && t.depictedSec !== t.expectedSec) ? ["task depiction"] : []),
  ];
  return missing;
}

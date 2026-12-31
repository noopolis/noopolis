import { observerFrames, type FramePair } from "./observer-frames.ts";
import { handoffTimeline } from "./handoff-timeline.ts";
import { fixtureTimeline } from "./fixture-timeline.ts";
import { continuitySummary } from "./continuity-summary.ts";
import { timelinePair } from "./word-comparison.ts";
import { addressTimeline } from "./address-timeline.ts";
import { shoppingTimeline } from "./shopping-timeline.ts";
import { bodyCoverage, showsActivity } from "./body-intervals.ts";
import { traceStart } from "./activity-evidence.ts";
import { auditBehavior, tally } from "./behavior-audit.ts";
import { observableRows } from "./behavior-screenplay.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import { formatClock } from "./trace-clock.ts";

interface PublicEvent {
  spokenId?: string | undefined;
  frame?: FramePair | undefined;
  text: string;
  participants: string[];
  received?: { agent: string; clock: string; partial: boolean; text: string }[];
}

function actorMinute() {
  return { observed: 0, asleep: 0, approaching: 0, walking: 0, stationary: 0, busy: 0, places: [] as string[], activities: [] as string[],
    lines: 0, words: 0, wakes: 0, refusals: 0, waits: 0 };
}

/** Full elapsed minutes (and any partial last minute). A visible idle body is different from no sample at all.
 * Presentation counts and explicit waits are telemetry. No prompt contents or internal reasoning are returned.
 */
export function observerTimeline(input: BehaviorTrace, audit = auditBehavior(input)) {
  const { trace, agents } = bodyCoverage(input);
  const start = traceStart(trace), step = trace.simSecondsPerTick;
  const cast = agents.filter(id => !id.startsWith("place:")).sort();
  const index = new Map(cast.map((name, i) => [name, i]));
  const minutes = audit.minutes.map((m, i) => ({
    speechPlaces: audit.conversation.repeatedPhrases.locations.minutes[i] ?? [],
    ...m, clock: formatClock(start + m.fromSec), actors: cast.map(actorMinute), events: [] as PublicEvent[],
    pantryConflicts: [] as { clock: string; agent: string; explanation: string }[],
    bodyConflicts: [] as { clock: string; agent: string; explanation: string }[],
  }));
  const minute = (time: number) => Math.floor((time - start) / 60);
  const actor = (e: { t: number; agent: string }) => minutes[minute(e.t)]?.actors[index.get(e.agent) ?? -1];
  if (step && step > 0) for (const span of trace.body?.spans ?? []) {
    const from = span.begin * step, until = Math.min(span.end * step, trace.durationSec);
    const column = index.get(span.agent);
    if (column === undefined) continue;
    for (let i = Math.floor(from / 60); i * 60 < until; i++) {
      const row = minutes[i]?.actors[column];
      if (!row) continue;
      const time = Math.min(until, (i + 1) * 60) - Math.max(from, i * 60);
      const place = [span.place, span.room].filter(Boolean).join("/");
      row.observed += time;
      if (span.sleeping) row.asleep += time;
      else if (span.activity === "walking") {
        if (span.stationary) row.stationary += time;
        else row.walking += time;
      }
      else if (showsActivity(span)) row.busy += time;
      if (place && !row.places.includes(place)) row.places.push(place);
      if (span.activity && !row.activities.includes(span.activity)) row.activities.push(span.activity);
    }
  }
  for (const leg of audit.review.indoorWalks.approaches) for (const window of leg.windows) {
    const from = window.t - start, until = window.until - start;
    for (let i = Math.floor(from / 60); i * 60 < until; i++) {
      const row = minutes[i]?.actors[index.get(leg.agent) ?? -1];
      if (row) row.approaching += Math.min(until, (i + 1) * 60) - Math.max(from, i * 60);
    }
  }
  for (const line of trace.speech) {
    const row = actor(line);
    if (row && line.kind === "say") { row.lines++; row.words += line.words; }
  }
  for (const wake of trace.sense) {
    const row = actor(wake);
    if (row) row.wakes++;
  }
  for (const action of trace.action) {
    const row = actor(action);
    if (!row) continue;
    if (!action.ok) row.refusals++;
    if (action.verb === "wait" && action.ok) row.waits++;
  }
  const context = observerFrames(trace, cast, audit.review.indoorWalks.approaches), c = audit.conversation;
  const sources = new Map(trace.speech.filter(s => s.kind === "say" && s.line).map(s => [s.line, s]));
  const prompts = new Map(c.promptLinks.map(row => [row.seq, row]));
  for (const e of observableRows(trace)) {
    const prompt = e.spokenId ? prompts.get(e.seq) : undefined;
    const received = prompt?.inputs.flatMap(id => {
      const s = sources.get(id);
      if (!s) return [];
      const band = s.heardBy?.[prompt.agent];
      const words = band === "clear" ? s.text : band === "partial" ? s.receipts?.[prompt.agent]?.words : undefined;
      return words ? [{ clock: s.clock, agent: s.agent, partial: band === "partial", text: words }] : [];
    });
    minutes[minute(e.t)]?.events.push({ frame: context.pair(e.t), spokenId: e.spokenId, text: e.text, participants: e.participants.filter(Boolean), ...(received && { received }) });
  }
  for (const issue of [...audit.embodiment.errors].sort((a, b) => a.t - b.t)) {
    minutes[minute(issue.t)]?.bodyConflicts.push({ clock: issue.clock, agent: issue.agent, explanation: issue.summary });
  }
  for (const issue of audit.storage.errors) {
    minutes[minute(issue.t)]?.pantryConflicts.push({ clock: issue.clock, agent: issue.agent, explanation: issue.summary });
  }
  const complete = minutes.filter(m => m.seconds > 0 && cast.length && m.actors.every(p => p.observed === m.seconds));
  const longWindows = c.questionWindows.filter(w => w.afterOnsetSec > 30);
  const summary = {
    continuity: continuitySummary(audit),
    openingTools: trace.portableStock?.map(({ item, owner, place, spot }) => ({ item, owner, place, spot })) ?? null,
    roomEvidence: audit.embodiment.locations.speech,
    indoorTravel: { starts: audit.review.indoorWalks.approaches.length + audit.checkout.aisleTrips.rows.length,
      withoutDuration: audit.checkout.aisleTrips.withoutDuration,
      seconds: minutes.reduce((total, m) => total + m.actors.reduce((n, a) => n + a.approaching, 0), 0),
      offers: audit.review.indoorWalks.offers.length },
    households: audit.review.households, householdPairs: audit.review.householdPairs, roomChanges: audit.review.rooms,
    start: trace.startClock, seconds: trace.durationSec, step, lines: c.utterances, words: c.words,
    switchTimes: c.onsetSec, linked: c.promptLinkedOnsetSec, short: c.lengthProfiles[0]?.all.counts[0] ?? 0,
    middleTurns: c.middleTurns.map(p => ({ joinWithinSec: p.joinWithinSec, all: p.all, linked: p.linked, recorded: p.recorded, modeled: p.modeled })),
    lengthProfiles: c.lengthProfiles.map(p => ({ joinWithinSec: p.joinWithinSec, counts: p.all.counts, samples: p.all.samples,
      distance: p.distance, reference: p.reference?.counts ?? null })),
    wordAccess: { eligible: c.wordAccess.eligible, verified: c.wordAccess.verified,
      checked: c.wordAccess.checked, over300: c.wordAccess.over300 },
    references: c.referenceOnsets, fast: c.reciprocal.wouldExceed240.length, reciprocal: c.reciprocal.samples,
    texts: { timing: audit.texts.timing, sent: audit.texts.records.length, checked: audit.texts.checked, errors: audit.texts.errors.length,
      unlinked: audit.texts.unlinked, unverifiedReads: audit.texts.records.filter(r => r.status === "unverified-read").length,
      presented: audit.texts.records.filter(r => r.status === "presented").length },
    normalHearing: c.normalHearing, addressed: audit.directed, questions: audit.questions, decisions: audit.decisions.outcomes,
    visit: { homes: audit.review.visitorPauses.homes, observed: audit.review.visitorPauses.observed,
      long: audit.review.visitorPauses.long, cutoff: audit.review.visitorPauses.cutoff },
    sharedEatingSec: audit.activity.meals.sharedSec, tasks: audit.activity.outcomes, trips: audit.embodiment.trips.length,
    travelHolds: audit.embodiment.stalls.length, unresolvedHolds: audit.embodiment.stalls.filter(t => t.unresolved).length,
    bodyMinutes: { complete: complete.length, affected: complete.filter(m => m.bodyConflicts.length > 0).length },
    bodyErrors: audit.embodiment.errors.length, refusals: audit.actions.refused.length, delayed: audit.actions.recovery.delayed.length,
    recoveryOpportunities: audit.actions.recovery.evaluable, recoveryCutShort: audit.actions.recovery.unknownAtThreshold,
    laptopSessions: audit.transfers.portable.devices.length, missingLaptopIds: audit.transfers.portable.devices.filter(r => !r.recorded).length,
    surfaceChoices: audit.transfers.portable.choices,
    receipts: audit.transfers.records.filter(e => e.receivedBy).length,
    questionWindows: { total: c.questionWindows.length, over30Sec: longWindows.length,
      stoppedBy: tally(longWindows.map(w => w.status)), incompletePresence: longWindows.filter(w => w.unknownSec > 0).length,
      withTextOrAction: longWindows.filter(w => w.firstText || w.firstAction).length },
    checkout: { openingAccounts: audit.checkout.openingAccounts, statuses: tally(audit.checkout.attempts.map(a => a.status)),
      errors: audit.checkout.errors.length },
    storage: { verified: audit.storage.verified, required: audit.storage.required, statuses: tally(audit.storage.rows.map(r => r.status)),
      errors: audit.storage.errors.length },
    transfers: audit.transfers.records.length, paid: audit.checkout.attempts.filter(a => a.amount !== null && a.status !== "conflict").length,
    attempts: audit.checkout.attempts.length, itemHistory: audit.itemHistory,
  };
  const pair = timelinePair(sources, minute);
  const review = audit.review;
  const pairs = [
    ...audit.conversation.answerContext.retention.review.map(r =>
      pair(r, r.agent + " · missing or reordered answer reminders " + r.first + " and " + r.second)),
    ...review.householdTiming?.episodes.matches.map(({ first: a, second: b }) =>
      pair({ earlier: Math.min(a.t, b.t), t: Math.max(a.task.t, b.task.t) }, a.agent + " and " + b.agent
        + " · parallel exchanges in separate homes then " + a.task.label + " for " + a.task.duration + "s")) ?? [],
    ...review.drinkReadiness.map(r => pair(r, r.agent + " · " + r.drink + " " + r.wording + " · preparation " + r.preparation
      + (r.by ? " by " + r.by : " in previous " + r.observedBeforeSec + "s"))),
    ...review.drinks.flatMap(r => r.nextSec === null ? [] : [pair({ earlier: r.earlier, t: r.earlier + r.nextSec },
      r.agent + " · drink " + (r.timed ? r.status + " " + (r.elapsedSec ?? "?") + "s" : "instant") + " · next decision after "
      + r.nextSec + "s (" + r.source + ")" + (r.nextTaskSec === null ? "" : " · next task after " + r.nextTaskSec + "s"))]),
    ...audit.activity.handling.map(r => pair(r, r.agent + " · " + r.kind + " " + r.item + " during " + r.label + " · both hands in use")),
    ...audit.activity.typing.map(r => pair({ earlier: r.earlier, t: r.from },
      r.agent + " typing while another task runs · " + r.label + " · " + r.seconds + "s" + (r.exclusive ? " · conflicting work" : " · review"))),
    ...review.rooms.visibility.flatMap(r => r.question ? [pair({ earlier: r.t, t: r.question.t },
      r.agent + " asked " + r.question.to + " about " + r.peer + " after a change of view · " + r.location)] : []),
    ...c.sameSpeakerIntervals.filter(r => step === 1 && r.words >= 5 && r.untilNextSec <= 1 && r.untilNextSec >= 0)
      .map(r => pair(r, r.agent + " began speaking again " + r.untilNextSec + "s after starting " + r.words + " words")),
    ...fixtureTimeline(review.fixtures, step, pair),
    ...handoffTimeline(review.handoffContext, pair),
    ...audit.actions.bedRises.rows.filter(r => r.evidence === "walk" || r.evidence === "up").map(r => pair(r,
      r.agent + " · gets up from bed after " + (r.evidence === "up" ? "getting up" : "walking in") + " without a recorded rest · events " + r.first + " and " + r.next)),
    ...audit.actions.walkingPairs.rows.flatMap(r => step && r.firstOutsideTick !== null ? [pair({ earlier: start + r.firstTick * step, t: start + r.firstOutsideTick * step },
      r.agent + " and " + r.peer + " · outside encounter range in " + r.outside + " of " + r.measured + " measured walking frames")] : []),
    ...audit.actions.trips.rows.filter(r => r.status !== "accepted").map(r => pair(r,
      r.agent + " · " + (r.status === "rejected" ? "trip refused" : "trip outcome unknown") + (r.redirect ? " · change of destination" : "")
      + " · request " + r.first + (r.next === null ? "" : " · result " + r.next))),
    ...audit.actions.immediateRetries.moves.map(r => pair(r, r.agent + " · another movement in one decision at one recorded time"
      + " · events " + r.first + " and " + r.next)),
    ...audit.actions.immediateRetries.rows.map(r => pair(r, r.agent + " · " + (r.kind === "open offer" ? "already offered · retry refused" : "same balance checked again")
      + " · one recorded time · events " + r.first + " and " + r.next)),
    ...audit.transfers.handling.groups.map(r => pair(r, r.agent + " · " + r.moves.length + " pickups or deposits at one recorded time"
      + (r.surfaces.length > 1 ? " · " + r.surfaces.length + " named surfaces" : "")
      + (r.sameObject ? " · same object picked up and put down" : ""))),
    ...review.returnedItems.pairs.flatMap(r => r.later.map(l => pair({ earlier: r.t, t: l.response?.t ?? l.t },
      r.agent + " spoke to " + r.to + " after handing back " + r.item + (r.itemId ? "" : " (same label)")
      + (l.correction ? " · possible correction about starting" : "") + (l.both === true ? " · prior words in prompt" : "")))),
    ...audit.transfers.portable.choices.map(r => pair(r, r.agent + " at " + r.at + " took " + r.item + " from "
      + r.selected + " · also available on " + r.alternatives.join(", "))),
    ...audit.texts.timing.pendingSpeech.map(r => pair(r, r.agent + " spoke while composing a text to " + r.to
      + (r.claim ? " · possible claim of sending" : "") + (r.terminalClock ? " · " + (r.terminal === "phone" ? "sent" : "cancelled") + " at " + r.terminalClock : " · outcome unobserved"))),
    ...audit.texts.timing.returns.map(r => pair(r, r.agent + " saw a text from " + r.to + " and sent " + r.characters
      + " characters back " + (r.inSameTick ? "on the same tick" : r.seconds + "s later")
      + (r.beganBeforeDisplay ? " · already writing" : ""))),
    ...review.lookups.filter(r => r.onlyReads || r.unavailable).map(r => pair({ earlier: r.t, t: r.t },
      r.agent + " · " + r.outcome + " · " + r.attempts + " lookups · " + r.empty + " empty · " + r.unavailable + " unavailable"
      + (r.unverified ? " · " + r.unverified + " without source verification" : ""))),
    ...audit.decisions.unresolved.map(r => pair({ earlier: r.t, t: r.t }, r.agent + " · decision " + r.outcome)),
    ...audit.activity.longestUnobserved.filter(r => r.seconds >= 120).map(r => pair({ earlier: r.fromSec,
      t: r.fromSec + Math.max(0, r.seconds - (step ?? 1)) }, r.agent + " · longest gap in observed activity · " + r.seconds + "s · "
        + (r.approachSec ? r.approachSec + "s of declared indoor travel · " : "") + r.intentionalWaits + " explicit waits" + (r.fromSec + r.seconds >= start + trace.durationSec ? " · cut off" : ""))),
    ...review.householdPairs.flatMap(h => [h.longestTogether, h.longestNoActivity].flatMap((v, i) => v &&
      !(i && v.earlier === h.longestTogether?.earlier && v.seconds === h.longestTogether.seconds)
      ? [pair({ earlier: v.earlier, t: v.t },
        h.first + " and " + h.second + " awake in " + v.room + " · " + v.seconds + "s"
        + (v.approachSec ? " · " + v.approachSec + "s of declared indoor travel" : "")
        + (v.withActivitySec ? " · activity shown for " + v.withActivitySec + "s" : v.approachSec ? "" : " with no activity shown")
        + " · " + (v.first.lines + v.second.lines) + " speech starts · " + (v.first.prompts + v.second.prompts) + " prompts inside")] : [])),
    ...review.households.flatMap(h => h.intervals.map(p => pair({ earlier: p.earlier, t: p.t - (step ?? 1) },
      h.child + " home · " + (p.state === "away" ? "other residents away" : "another resident at the threshold") + " for " + p.seconds + "s"
        + (p.after === "cutoff" ? " · cut off" : "") + (p.visitorsSeenInside.length ? " · visitor present during interval" : "")))),
    ...review.rooms.crossings.map(r => pair({ earlier: r.t, t: r.t + (r.nextPromptSec ?? 0) },
      r.entrant + " entered the " + r.room + (r.arrivalFirst ? " before " : " after ") + r.agent + " left on the same tick"
        + (r.shown ? " · entry shown at next prompt" : ""))),
    ...review.publicSound.events.map(e => pair({ earlier: e.t, t: Math.max(e.t, e.t + e.observedSec - (step ?? 1)) },
      "Street applause · " + e.notices.filter(n => n.prompt).length + "/" + e.notices.length + " in range received a prompt")),
    ...c.wordAccess.rows.filter(r => (r.minimumWpm ?? 0) > 300).map(r => pair(r,
      r.agent + " saw word " + r.position + " of " + r.fullLength + " from " + r.from + " after " + r.elapsedSec
      + "s · " + (r.match === "verified" ? "verified prompt" : "unique quote only")
      + " · over 300 words/min even allowing a tick")),
    ...c.sharedReplies.links.map(r => pair(r, r.first + " and " + r.next + " used the same " + r.words + " words"
      + (r.beforeAvailable ? " · second start before first line available" : ""))),
    ...c.rhythm.dense.map(r => pair(r, r.room + " · five starts in " + (r.t - r.earlier) + "s · " + r.speakers + " speakers"
      + (r.measuredOverlap ? " · recorded overlap" : r.measuredOverlap === null && r.estimatedOverlap ? " · estimated overlap" : ""))),
    ...c.rhythm.estimated.aligned.map(r => pair(r, r.speakers.join(" and ") + " · four starts exactly at estimated speech ends"
      + (r.linked === null ? "" : " · previous words verified in " + r.linked + "/4 prompts"))),
    ...c.rhythm.regular.map(r => pair(r, r.room + " · four equal intervals of " + (r.t - r.earlier) / 4 + "s between starts")),
    ...audit.embodiment.locations.review.map(r => pair(r,
      r.agent + " · " + r.kind + " at " + r.place + " · " + r.reason
      + (r.expected && r.source !== "unknown" ? " · " + (r.partner || "event") + " " + r.expected : "")
      + (r.observed && r.source !== "unknown" ? " · frame " + r.observed : ""))),
    ...review.homeArrivals.filter(r => r.residents !== "present" || r.interior).map(r => pair(r,
      r.agent + " visited " + r.place + " · arrived at " + (r.spot ?? "unknown spot") + " · residents " + r.residents
      + (r.interior ? " · moved toward " + r.interior.spot + " (residents " + r.interior.residents + ")" : " · no interior move recorded"))),
    ...review.visitorPauses.rows.filter(r => r.status === "observed" || r.status === "cutoff").map(r => pair(r,
      r.agent + " spoke at the door in " + r.place + " · " + r.seconds + "s to "
      + (r.next ? "next prompt (" + r.source + ")" : "recording end")
      + " · " + r.otherSpeech + " other spoken starts at this home" + (r.departure ? " · chose to move on" : ""))),
    ...review.conversationPauses.rows.filter(r => r.source === "pause" || r.identical).map(r => pair(r,
      r.agent + " · " + r.seconds + "s after " + (r.estimated ? "estimated end of " : "") + r.anchor + " · " + r.source
      + " · " + r.choice + (r.identical ? " · same words again" : ""))),
    ...review.decisionPauses.intervals.filter(r => r.seconds >= 180).map(r => pair(r, r.agent + " · " + r.seconds
      + "s between prompts, no activity shown · " + (r.waited ? "chose wait" : r.drink ? "after drink" : "last command " + r.last)
      + " · next prompt " + r.source + (r.delaySec !== null ? " after scheduled " + r.delaySec + "s" : "")
      + (r.lateSec ? " · " + r.lateSec + "s past due" : ""))),
    ...review.overheard.entries.filter(r => r.beforeTarget).map(r => pair(r,
      r.person + " spoke back after hearing " + r.speaker + " address " + r.addressed + (r.targetShown ? " · addressee shown" : "") + " · shown after " + (r.presented - r.earlier)
      + "s · spoke " + (r.t - r.presented) + "s later" + (r.alsoAddressed ? " · also addressed" : ""))),
    ...audit.embodiment.separatedHearing.map(r => pair(r, r.summary)),
    ...audit.embodiment.stalls.flatMap(r => r.hold ? [pair({ earlier: r.hold.from, t: r.hold.from + r.hold.seconds - (step ?? 1) },
      r.agent + " stopped " + r.hold.seconds + "s toward " + r.destination + " · " + (r.hold.reason || "reason unknown"))] : []),
    ...review.equipmentWaits.rows.map(r => pair(r, r.agent + " waited for the " + r.prop + " in use by " + r.other
      + (r.afterSec === null ? " · " + r.status : " · next prompt " + r.afterSec + "s after release")
      + (r.inUse ? " · shown in use again" : "") + (r.saysFree ? " · text says free" : r.saysStopped ? " · text mentions prior use ending" : ""))),
    ...[...review.waitClocks.rows, ...review.waitClocks.durations].map(r => pair({ earlier: r.t, t: Math.min(r.until, start + trace.durationSec - (step ?? 1)) },
      r.agent + " · timed wait" + ("seconds" in r ? " for " + String(r.seconds) + "s" : r.nextDay ? " until next day" : "") + " · " + r.shownEarly + "/" + r.early + " intervening prompts with a verified reminder · "
      + (r.afterSec === null ? r.status : "next prompt " + r.afterSec + "s after due · " + r.atDue))),
    ...review.roomSpeech.map(r => pair(r, r.agent + " spoke without naming anyone · " + r.listeners.length
      + " clear listeners · " + (r.status === "presented" ? "prompted " + r.first
        : r.status === "none-within-30s" ? "no verified prompt within 30s" : r.status))),
    ...c.answerContext.encounters.rows.filter(r => r.firstWithout).map(r => pair(r, r.agent + " · remembered " + r.to
      + " at another place · own question quoted in " + r.withQuestion + "/" + r.reminders + " later prompts")),
    ...c.answerContext.rows.filter(r => r.firstWithout).map(r => pair(r, r.agent + " · remembered reply from " + r.to
      + " · own question quoted in " + r.withQuestion + "/" + r.reminders + " later prompts")),
    ...review.repeatedExchanges.returns.map(r => pair(r, r.agent + " · related words from " + r.to
      + " · earlier reply quoted in " + r.withAnswer + "/" + r.prompts + " prompts · both lines in " + r.withBoth)),
    ...review.repeatedExchanges.rows.map(r => pair(r, r.agent + " and " + r.to + " · repeated reply after similar words"
      + (r.answerPresented ? " · earlier reply shown at " + r.answerPresented : " · prior exposure unverified"))),
    ...review.repeatedDetails.links.map(r => pair(r, "“" + r.detail + "” · " + r.from + " to " + r.via
      + " · verified at " + r.presented + " · " + r.via + " later said it to " + r.to)),
    ...review.checkoutWindows.flatMap(r => r.afterWait.map(g => pair(g,
      r.agent + " waited at checkout after payment · " + (g.specified ? "specified wait" : "unspecified wait")
        + " · " + g.seconds + "s to " + g.source + " input · other shoppers observed at start " + g.otherShoppers
        + " · verified sales to others during wait " + g.salesDuring))),
    ...review.checkoutWindows.map(r => pair({ earlier: r.t, t: Math.max(r.t, r.until - (step ?? 1)) },
      r.agent + (r.phase === "paid" ? " after paying" : " stepped back from checkout") + " · " + r.observedSec + "s observed · "
        + r.atTillSec + "s at till · " + r.outsideSec + "s outside · " + r.waits + " waits · " + r.prompts + " prompts · " + r.stop)),
    ...audit.checkout.attempts.flatMap(r => r.firstPick === null ? [] : [pair({ earlier: r.firstPick, t: r.t },
      r.agent + " · basket $" + r.pickedTotal + ", charged $" + r.amount + " · " + r.status)]),
    ...audit.portions.displays.filter(d => d.excess).map(d => pair({ earlier: d.held[0]?.t ?? d.t, t: d.t },
      d.agent + " shown " + d.listed + " portions · at most " + d.available + " free" + (d.confirmed ? "" : " (inferred from later consumption)"))),
    ...audit.activity.meals.company.filter(r => r.seconds >= 60).map(r => pair({ earlier: r.t, t: r.until - 1 },
      r.agent + " ate in company for " + r.seconds + "s · " + r.prompts + " prompts, " + r.lines + " lines, " + r.waits + " waits")),
    ...audit.activity.meals.opportunities.map(r => pair({ earlier: r.t, t: Math.min(start + trace.durationSec - 1, r.until) },
      r.agent + " near " + r.firstEater + " eating · " + r.observedSec + "s · " + r.status
      + (r.lastEatingSecAgo !== null ? " · ate " + r.lastEatingSecAgo + "s earlier" : "")
      + (r.visibleTaskSec !== null ? " · shown after " + r.visibleTaskSec + "s"
        : r.firstPromptSec !== null ? " · next prompt after " + r.firstPromptSec + "s"
        : r.sameTickPrompt ? " · prompt on same tick" : " · no prompt"))),
    ...audit.transfers.portable.tools.flatMap(tool => tool.steps.flatMap((step, i) => {
      const prior = tool.steps[i - 1];
      return prior ? [pair({ earlier: prior.t, t: step.t }, tool.item + " · " + prior.agent + " " + prior.kind
        + " → " + step.agent + " " + step.kind + " · " + (step.t - prior.t) + "s")] : [];
    })),
    ...c.noWords.map(r => pair(r, r.agent + (r.faint ? " heard faintly by " + r.faint + ", no words" : " no recorded listener")
      + (r.context ? " · " + r.context : ""))),
    ...longWindows.flatMap(w => {
      const related = [];
      if (w.firstText) related.push(pair({ earlier: w.earlier, t: w.firstText.t },
        w.agent + " asked · " + w.to + " texted " + (w.firstText.to || "someone") + " " + (w.firstText.t - w.earlier) + "s later"));
      if (w.firstAction) related.push(pair({ earlier: w.earlier, t: w.firstAction.t },
        w.agent + " asked · " + w.to + " · " + w.firstAction.verb + " " + (w.firstAction.t - w.earlier) + "s later"));
      const closed = w.status === "address-back" ? "next address back" : w.status === "new-question" ? "new question" : "recording ends";
      const when = w.status === "end-of-recording" ? Math.max(w.from, w.until - (step ?? 1)) : w.until;
      related.push(pair({ earlier: w.earlier, t: when }, w.agent + " → " + w.to + " · " + w.afterOnsetSec + "s until " + closed
        + " · after presentation " + w.togetherSec + "s together, " + w.apartSec + "s apart"
        + (w.asleepSec ? ", " + w.asleepSec + "s asleep" : "") + (w.unknownSec ? ", " + w.unknownSec + "s unknown" : "")
        + (w.unknownSec && w.listenerElsewhereSec ? " · " + w.to + " outside original room " + w.listenerElsewhereSec + "s" : "")));
      return related;
    }),
    ...c.duringTasks.delayedAtCompletion.flatMap(r => r.nextSpeech === null ? [] : [pair({ earlier: r.from, t: r.nextSpeech },
      r.agent + " spoke to " + r.other + " near task completion, " + r.afterSec + "s after " + r.kind + " cue")]),
    ...review.doors.overlaps.map(r => pair(r, r.people.join(" and ") + " in the same bathroom for " + r.seconds + "s")),
    ...review.doors.attempts.map(r => pair({ earlier: r.t, t: Math.max(r.t, r.until - (r.stop === "recording-ended" ? step ?? 1 : 0)) },
      r.agent + " · bathroom shut" + (r.supplied ? " · identified " + r.supplied : "") + " · " + (r.until - r.t) + "s to " + r.stop)),
    ...review.outgoingMedia.flatMap(r => [
      ...(r.offer ? [pair({ earlier: r.t, t: r.t }, r.agent + " offered a " + r.offer + " in a text-only message")] : []),
      ...r.reports.map(f => pair(f, r.agent + " reported sending something after texting about " + r.topics.join(", "))),
    ]),
    ...review.mediaReferences.map(r => pair(r, r.agent + " mentioned sending a " + r.topic + " after a related text from " + r.from)),
    ...shoppingTimeline(audit, pair),
    ...review.outsidePlans.map(r => pair({ earlier: r.t, t: Math.max(r.t, r.until - (step ?? 1)) },
      r.agent + " mentioned waiting outside · " + r.outsideSec + "s outside in " + r.observedSec + "s · " + r.stop)),
    ...review.indoorWalks.offers.map(r => pair({ earlier: r.t, t: r.pickup?.t ?? r.t },
      r.agent + " offered " + r.item + " to " + r.to + " with " + r.remainingSec + "s left to " + r.spot
      + (r.frame ? "" : " · destination frame unavailable")
      + (r.pickupRelativeSec === null ? " · pickup unconfirmed" : r.pickupRelativeSec === 0 ? " · taken at timer end"
        : " · taken " + Math.abs(r.pickupRelativeSec) + "s " + (r.pickupRelativeSec < 0 ? "before" : "after") + " timer end"))),
    ...review.indoorWalks.decisions.filter(r => r.interrupted || r.outcome === "no prompt").map(r => pair(r,
      r.agent + " · " + r.spot + (r.interrupted ? " after " + r.interrupted : "") + " · " + r.outcome + (r.afterSec === null ? "" : " +" + r.afterSec + "s after timer"))),
    ...review.indoorWalks.contacts.map(r => pair({ earlier: r.earlier, t: r.promptSec === null ? r.t : r.earlier + r.promptSec },
      r.from + " addressed " + r.agent + " walking to " + r.spot + " · " + (r.promptSec === null ? r.status
        : r.afterHearingSec === null ? "prompt at +" + r.promptSec + "s" : r.afterHearingSec + "s from receipt to prompt"))),
    ...review.indoorWalks.physical.map(r => pair(r, r.agent + " · " + (r.ok ? "recorded " : "refused ") + r.kind + " on the way to " + r.spot)),
    ...review.conversationAfterMove.map(r => pair({ earlier: r.earlier, t: Math.min(start + trace.durationSec - 1, r.until) },
      r.agent + " spoke after choosing " + r.spot + (r.remaining === null ? " · crossing time unknown" :
        r.remaining ? " · " + r.remaining + "s left on timer" : " · timer ended") + " · " + r.stillSec + "s observed idle · "
        + (r.censored ? "recording ends" : r.nextPromptSec + "s to next prompt"))),
    ...review.itemRequests.flatMap(r => [
      ...r.laterMentions.map(e => pair({ earlier: r.t, t: e.t }, e.agent + " mentioned " + r.item + " again to " + r.agent + " · heard " + (e.heard ?? "unknown"))),
      ...(r.firstAddressBack ? [pair({ earlier: r.t, t: r.firstAddressBack.t }, r.agent + " · " + r.form + " to " + r.to + " for " + r.item
        + " · " + r.firstAddressBack.agent + " addressed " + r.agent + " after " + (r.firstAddressBack.t - r.t) + "s")] : []),
      pair({ earlier: r.t, t: r.receipt?.t ?? r.t + Math.max(0, r.observedAfterSec - (step ?? 1)) },
        r.agent + " · " + r.form + " to " + r.to + " for " + r.item + " · " + r.status + (r.receipt
          ? " in " + (r.receipt.t - r.t) + "s" + (r.receipt.from ? " via " + r.receipt.from : "")
          : " · " + r.observedAfterSec + "s to " + r.stop)),
    ]),
    ...addressTimeline(audit, pair),
    ...review.textRevisits.rows.map(r => pair(r, r.agent + " used words from an earlier text from " + r.from
      + " · " + r.shared.join(", ") + (r.next ? " · next prompt " + r.next : " · no next prompt within 5 min"))),
    ...review.renewedQuestions.rows.map(r => pair(r, r.agent + " asked " + r.to + " again about " + r.shared.join(", ")
      + (r.answers.length ? r.answers.map(a => " · related " + a.via + " shown at " + a.presented
        + (a.wordsInPrompt === null ? "" : a.wordsInPrompt ? " · wording in new prompt" : " · wording absent from new prompt")).join("")
        : " · no verified related reply"))),
    ...review.afterMeals.flatMap(r => r.participants.map(p => pair(p,
      r.agent + " said “" + r.phrase + "” · " + p.agent + " · " + p.status
      + (p.finished ? " · next prompt " + (p.prompt ?? "unseen") + " · next speech " + (p.spoken ?? "unseen")
        + (p.work ? " · " + p.work.label + " " + p.work.at : "") : "")))),
    ...review.taskQuestions.map(r => pair(r, r.agent + " asked " + r.to + " about " + r.activity + " · " + r.status
      + (r.sinceEndSec === null ? "" : " " + r.sinceEndSec + "s earlier")
      + r.current.map(c => " · " + c.label + (c.shown === true ? " shown" : c.shown === false ? " absent from prompt" : " (visibility unknown)")).join(""))),
    ...review.taskMentions.filter(r => !r.attempts.length).map(r => pair({ earlier: r.t, t: r.t + Math.max(0, r.observedAfterSec - (trace.simSecondsPerTick ?? 1)) },
      r.agent + " mentioned " + r.activity + " · no matching start seen in " + r.observedAfterSec + "s")),
    ...review.taskMentions.flatMap(r => r.attempts.map(a => pair({ earlier: r.t, t: a.t },
      r.agent + " mentioned " + r.activity + " · " + a.status + (a.active ? " (already active)" : "")))),
    ...review.repeatedPreparation.map(r => pair(r, r.agent + " completed " + r.label + " twice" + (r.interveningPurchaseOrReceipt ? " with new items" : ""))),
    ...review.textsAfterContact.map(r => pair(r, r.agent + " texted " + r.to + " after clear in-person speech")),
    ...c.passingHearing.review.map(r => pair(r, r.agent + " to " + r.listener + " · clear receipt · "
      + r.status + " after " + r.outsideAfterSec + "s · " + r.firstOutsideM + " m")),
    ...c.repeatedOpenings.rows.map(r => pair(r, r.agent + " repeated a " + r.kind + " to " + r.to
      + " · first " + r.opening.band + " · repeat " + r.repeat.band
      + (r.repeat.formShown === false ? " · repeated wording incomplete" : "")
      + (r.repeat.as === "someone" ? " · repeat unattributed" : "")
      + (r.reply?.as === "someone" ? " · return unattributed" : "")
      + (r.reply ? " · intervening line at " + r.reply.at + " · " + r.reply.band + (r.reply.shownWords === null
        ? " · prior exposure unverified" : " · shown " + r.reply.shownWords + "/" + r.reply.spokenWords + " words") : " · no linked return"))),
    ...review.recurringQuestions.map(r => pair(r, r.agent + " asked about “" + r.shared.join(", ") + "” twice · hearing " + r.replyHeard)),
    ...review.pickupHistory.flatMap(r => [
      pair(r, r.attempts + " failed pickups of " + r.item + " · " + r.durationSec + "s"),
      ...(r.next ? [pair({ earlier: r.t, t: r.next.t }, r.next.agent + " · " + r.next.kind + " " + r.next.item + " after " + r.attempts + " failed pickups")] : []),
    ]),
    ...review.speechAfterRefusal.map(r => pair(r, r.agent + " spoke after unsuccessful " + r.verb + (r.repeatsTarget ? " · same target" : ""))),
    ...audit.activity.meals.starts.filter(r => r.gapSec !== null).map(r => pair(r,
      r.first + " and " + r.second + " started eating " + r.gapSec + "s apart · " + r.overlapSec + "s shared · "
      + r.prompts + " prompts, " + r.speech + " spoken starts by these two during overlap")),
    ...review.taskRepetition.routines.flatMap(r => r.next ? [pair(r.next,
      r.agent + " restarted " + r.activity + " " + r.next.afterSec + "s after completion · " + r.next.status
      + (r.next.foodOrDrink ? " · intervening food or drink command" : "")
      + (r.next.completionInPrompt === null ? " · prompt unknown" : r.next.completionInPrompt ? " · completion in prompt" : " · completion absent from prompt")
      + " · " + (r.prompts.notices + r.prompts.reminders) + "/" + r.prompts.recorded + " recorded prompts with cue")] : []),
    ...review.taskRepetition.restarts.map(r => pair(r, r.agent + (r.linked ? " resumed " : " restarted ") + r.label + " after " + r.spentSec + "s of work and a " + r.breakSec + "s break")),
    ...audit.activity.workSessions.sessions.filter(r => r.periods.length > 1).map(r => pair({ earlier: r.earlier, t: Math.max(r.earlier, r.t - (step ?? 1)) },
      r.agent + " · " + r.label + " · " + r.periods.length + " adjoining periods, " + r.observedSec + "s · " + r.status)),
    ...review.taskRepetition.series.map(r => pair(r, r.agent + " began " + r.label + " " + r.starts + " times · start gaps " + r.startIntervals.join(", ") + "s")),
    ...review.visibleText.rows.map(r => pair({ earlier: r.t, t: r.t }, r.agent + " · " + r.kind + " · " + r.issue)),
    ...review.interfaceSpeech.map(r => pair(r, r.agent + " mentioned a control after a refusal")),
    ...review.whereabouts.map(r => pair(r, r.agent + " asked about " + r.other + " after clear speech")),
  ].filter(r => minutes[r.first.index] && minutes[r.last.index]).sort((a, b) => a.last.index - b.last.index);
  return { summary, cast, minutes, pairs, frames: context.frames };
}
export type ObserverTimeline = ReturnType<typeof observerTimeline>;

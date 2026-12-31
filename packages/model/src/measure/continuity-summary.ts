import { sharedSpeechTotals } from "./household-presence.ts";
import type { auditBehavior } from "./behavior-audit.ts";

/** Safe totals for the offline timeline. A new decision may leave work
 * running, and one decision can contain more than one attempt. */
export function continuitySummary(audit: ReturnType<typeof auditBehavior>) {
  const { review, decisions, actions, activity, conversation } = audit;
  const { namedListeners: names, planStarts: plans, drinkReadiness: drinks } = review;
  const { speechOverlap: overlap, repeatedPhrases: phrases, repeatedPairs: pairs, sharedWording: shared } = conversation;
  const { workSessions: work } = activity;
  const long = work.attention.periods.filter(p => p.observedSec > 440);
  const known = long.filter(p => p.recordedAtStart && p.wakes.every(w => w.source !== "unknown"));
  const arrivals = review.indoorWalks.decisions;
  const observed = arrivals.filter(a => a.fullWindow && a.recorded);
  const interrupted = observed.filter(a => a.interrupted !== null);
  const { destinations } = audit.embodiment.locations;
  const immediate = plans.filter(p => p.when === "immediate");
  return {
    familyAddress: review.familyAddress.summary, phoneAccess: review.phoneAccess.summary,
    fixtures: review.fixtures.changes.summary,
    several: shared.several.summary,
    firstPerson: shared.firstPerson.summary,
    sameWork: shared.sameWork.summary,
    futureSequences: conversation.futureSequences.summary,
    sharedWork: shared.actionPhrase.summary,
    repeatedWork: conversation.repeatedWork.summary,
    workPhrase: conversation.repeatedWork.phrase.summary,
    locations: phrases.locations.summary,
    submittedSpeech: conversation.submittedSpeech.summary,
    questionAccess: conversation.questionAccess.summary,
    afterConversation: review.conversationPauses.summary,
    mixedSpeech: review.conversationPauses.mixed.summary,
    arrivals: { total: arrivals.length, observed: observed.length, noPrompt: observed.filter(a => a.outcome === "no prompt").length,
      afterWork: interrupted.length, noPromptAfterWork: interrupted.filter(a => a.outcome === "no prompt").length },
    sharedSpeech: sharedSpeechTotals(review.householdPairs),
    offerWindows: audit.transfers.offerWindows.totals,
    books: { starts: audit.transfers.portable.books.length, missing: audit.transfers.portable.books.filter(r => !r.recorded).length },
    decisions: decisions.total, explicit: decisions.explicit, unresolved: decisions.unresolved.length,
    walkingPairs: actions.walkingPairs.summary,
    trips: actions.trips.summary, bedRises: actions.bedRises.summary, commands: actions.commands, immediateRetries: actions.immediateRetries.summary,
    personalTransfers: actions.personalTransfers.summary, handlingRounds: actions.handlingRounds.summary,
    textIssues: review.visibleText.rows.length, outputs: review.visibleText.checked,
    pairs: { eligible: pairs.eligible, opportunities: pairs.opportunities, hits: pairs.rows.length, unlocated: pairs.unlocated,
      exact: pairs.rows.filter(r => r.exact).length, shown: pairs.rows.filter(r => r.allShown).length, joined: pairs.joined,
      afterMinute: pairs.afterMinute, afterMinuteHits: pairs.rows.filter(r => (r.gap ?? 0) >= 60).length },
    speakerRange: conversation.speakerRange, addressedPlaces: conversation.addressedPlaces.summary,
    fridge: review.taskRepetition.fridge.summary,
    afterUnheard: { next: conversation.afterUnheard.length, exact: conversation.afterUnheard.filter(r => r.sameWords).length,
      again: conversation.afterUnheard.filter(r => r.band === "unheard").length },
    ongoingVoices: overlap.delivery.summary,
    overlap: { recorded: overlap.recorded, modeled: overlap.modeled, cues: overlap.cues.totals, unknown: overlap.cues.unknown },
    afterHearing: { eligible: shared.heard.eligible, opportunities: shared.heard.opportunities, hits: shared.heard.hits,
      identical: shared.heard.identical, across: shared.heard.across, thirdParty: shared.heard.thirdParty },
    shared: { eligible: shared.eligible, opportunities: shared.opportunities, simultaneous: shared.simultaneous,
      unlocated: shared.unlocated, hits: shared.rows.length, identical: shared.rows.filter(r => r.identical).length,
      shown: shared.rows.filter(r => r.shown).length, joined: shared.joined },
    phrases: { eligible: phrases.eligible, opportunities: phrases.opportunities, spans: phrases.spans,
      hits: phrases.rows.length, identical: phrases.rows.filter(r => r.identical).length, joined: phrases.joined },
    names: { spokenOnly: names.spokenOnly.summary, spoken: names.spoken, self: names.forms.filter(r => r.self).length, handles: names.forms.filter(r => r.handle).length,
      candidates: names.reception.length, known: names.reception.filter(r => ["clear", "partial", "gist", "no receipt"].includes(r.band)).length,
      missed: names.review.length, bystander: names.review.filter(r => r.others.length).length },
    renewedPickups: review.proposedPickups.renewals.summary,
    proposedPickups: review.proposedPickups.summary,
    planCoverage: review.planCoverage,
    plansAfterWork: review.plansAfterWork.summary,
    plans: { started: plans.filter(p => p.starts > 0).length, completed: plans.filter(p => p.completions > 0).length,
      interrupted: plans.filter(p => p.interruptions > 0).length, cutShortWithoutStart: plans.filter(p => p.activity && !p.starts && !p.fullWindow).length,
      observed: plans.length, mapped: plans.filter(p => p.activity).length, immediate: immediate.length,
      immediateMapped: immediate.filter(p => p.activity).length, immediateNextTask: immediate.filter(p => p.first).length,
      immediateCutShort: immediate.filter(p => !p.first && !p.fullWindow).length },
    basketSelections: { shopper: audit.checkout.selections.filter(s => s.source === "shopper").length,
      release: audit.checkout.selections.filter(s => s.source === "release").length,
      unknown: audit.checkout.selections.filter(s => s.source === "unknown").length },
    roomDestinations: { lines: destinations.length,
      here: destinations.filter(r => r.speaker === "here").length,
      unknown: destinations.filter(r => r.speaker === "unknown").length,
      withNamedListener: destinations.filter(r => r.form === "invitation" && r.speaker === "here"
        && r.listeners.some(l => l.position === "here")).length },
    headingHome: { claims: review.headingHome.length, alreadyThere: review.headingHome.filter(r => r.atHome).length,
      unknown: review.headingHome.filter(r => r.atHome === null).length },
    reportedMeals: review.reportedMeals.summary,
    mealReadiness: { claims: audit.portions.readiness.length,
      unknownStock: audit.portions.readiness.filter(r => r.unclaimedUpperBound === null).length,
      noCompletedPreparation: audit.portions.readiness.filter(r => !r.completed).length,
      visibleUnderway: audit.portions.readiness.filter(r => r.attempts.some(t => t.status === "underway" && t.visibleAtDecision)).length },
    drinks: { claims: drinks.length, noRecordedWork: drinks.filter(d => d.preparation === "not seen").length,
      unverified: drinks.filter(d => d.preparation === "unverified").length },
    work: { onset: work.attention.onset, starts: work.starts, excluded: work.excluded, joined: work.joined, sessions: work.sessions.length,
      periods: work.attention.periods.length, prompted: work.attention.prompted, missingSource: work.attention.missingSource,
      routine: work.attention.routine, over440: long.length, known: known.length,
      withRoutine: known.filter(p => p.wakes.some(w => w.source === "routine")).length },
  };
}

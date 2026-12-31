import type { HeadlessEvalReport } from "./headless-eval.ts";

export function formatEvaluation(report: HeadlessEvalReport): string[] {
  const ev = report.evaluation, rounds = report.run.structuredRounds;
  const { embodiment, transfers, review, portions, checkout, conversation, actions, activity, decisions, questions } = report.audit;
  const onset = conversation.onsetSec, access = conversation.wordAccess;
  const { itemHistory, texts, storage } = report.audit;
  const inventory: Record<string, number> = {};
  for (const b of itemHistory) if (b.last) inventory[b.last] = (inventory[b.last] ?? 0) + b.count;
  const handling = actions.handlingRounds.summary;
  const offers = conversation.sharedWording.actionPhrase.summary, retries = actions.immediateRetries.summary;
  const lines = [
    `Checks ${ev.packId} ${ev.failedGates.length ? "FAIL" : report.missingEvidence.length ? "INCOMPLETE" : ev.passed ? "PASS" : "FAIL"} (${ev.coverage.checkedRules}/${ev.coverage.totalRules} observed) | judge ${report.judgeStatus}${ev.failedGates.length ? " [gates: " + ev.failedGates.join(", ") + "]" : ""}`,
    ...(report.run.integrity === "unverified" ? ["  No recording checksums available. Observation files unverified."] : []),
    ...(report.missingEvidence.length ? ["  Missing evidence — " + report.missingEvidence.join(", ")] : []),
    ...[...embodiment.errors, ...storage.errors].sort((a, b) => a.t - b.t).slice(0, 5).map(e =>
      `  Conflict · ${e.clock} ${e.agent} at ${e.place} · ${e.summary}`),
    `  Same-room speaker changes ${onset.samples}, onset p50/p95 ${onset.p50 ?? "—"}/${onset.p95 ?? "—"}s, ties ${onset.tied}, measured end-to-start gaps ${conversation.signedGapSec.samples}`,
    `  Speaker changes after hearing the previous line in this prompt ${conversation.promptLinkedOnsetSec.samples}, p50/p95 ${conversation.promptLinkedOnsetSec.p50 ?? "—"}/${conversation.promptLinkedOnsetSec.p95 ?? "—"}s`,
    `  Reciprocal turns within 30s needing over 240 wpm to finish before the next onset ${conversation.reciprocal.wouldExceed240.length}/${conversation.reciprocal.samples} (overlap possible)`,
    ...(access.eligible ? [
      `  Words in a decision · timing for ${access.checked}/${access.eligible} listener receipts · ${access.verified} verified by ID · ${access.rows.length - access.verified} unique quotes only`,
      `    Over 240/300/360 words per minute even allowing one tick · ${access.over240}/${access.over300}/${access.over360} cases for review`,
      ...access.rows.filter(r => (r.minimumWpm ?? 0) > 300).slice(0, 4).map(r =>
        `    ${r.clock} ${r.agent} saw word ${r.position} of ${r.fullLength} from ${r.from} after ${r.elapsedSec}s · ${r.match}`),
    ] : []),
    `  Same wording from different people in ≤3s, 5+ words ${conversation.sharedReplies.links.length}/${conversation.sharedReplies.opportunities} candidate pairs | prompts with speech already in progress ${conversation.sharedReplies.recorded ? conversation.sharedReplies.notices : "unknown"}`,
    ...(conversation.rhythm.available ? [
      `  Five consecutive starts in ≤6s ${conversation.rhythm.dense.length}/${conversation.rhythm.windows} | evenly spaced ${conversation.rhythm.regular.length} | multi-speaker windows, gaps ≤30s, windows can overlap`,
    ] : []),
    ...conversation.middleTurns.map(p => {
      const { separate, linkedSeparate } = p.modeled;
      return `  A–B–A ${p.joinWithinSec ? "joined" : "segments"} · brief B ${p.all.brief}/${p.all.n} · no modeled overlap ${separate.brief}/${separate.n} · of these with both prompt links ${linkedSeparate.brief}/${linkedSeparate.n} · no measured overlap ${p.recorded.separate.brief}/${p.recorded.separate.n}`;
    }),
    ...conversation.lengthProfiles.map(p => `  One to three words ${p.all.counts[0]}/${p.all.samples} ${p.joinWithinSec === null ? "segments" : "after joining same-speaker fragments within " + p.joinWithinSec + "s"} | CHiME-6 length distribution distance ${p.distance?.toFixed(3) ?? "unavailable"}`),
    `  First speech to the other person after ≥30s, near task completion ${conversation.duringTasks.delayedAtCompletion.length}/${conversation.duringTasks.delayed} cues | ${conversation.duringTasks.groups.atCompletion.distinctUtterances}/${conversation.duringTasks.groups.delayed.distinctUtterances} distinct utterances`,
    ...(conversation.answerContext.reminders ? [`  Recalled answers · own question attributed in ${conversation.answerContext.withQuestion}/${conversation.answerContext.reminders} occurrences across ${conversation.answerContext.rows.length} exchanges · immediately before ${conversation.answerContext.adjacent} · second answer present ${conversation.answerContext.withSecondAnswer}`] : []),
    ...(conversation.answerContext.encounters.reminders ? [`  Earlier visits · own question attributed in ${conversation.answerContext.encounters.withQuestion}/${conversation.answerContext.encounters.reminders} answer reminders`] : []),
    ...(conversation.answerContext.retention.checked ? [`  Both selected replies retained in order ${conversation.answerContext.retention.retained}/${conversation.answerContext.retention.checked} prompts · ${conversation.answerContext.retention.distinctPairs} distinct pairs`] : []),
    ...(conversation.passingHearing.clear ? [`  Clear passing receipts with full distance samples ${conversation.passingHearing.complete}/${conversation.passingHearing.clear} · review ${conversation.passingHearing.review.length}`] : []),
    ...conversation.passingHearing.review.slice(0, 6).map(r => `    ${r.clock} ${r.agent} to ${r.listener} · ${r.status} after ${r.outsideAfterSec}s at ${r.firstOutsideM} m`),
    `  Normal speech, strongest hearing per line ${JSON.stringify(conversation.normalHearing)}`,
    ...(conversation.unfinished.length ? [`  Still pending at recording end or missing receipt — ${conversation.unfinished.length}`] : []),
    ...conversation.noWords.slice(0, 4).map(l => `    ${l.clock} ${l.agent} at ${l.place} — ${l.faint ? "voice only for " + l.faint + " listeners" : "no recorded listener"}${l.context ? " · " + l.context : ""}`),
    `  Prompt wording verified ${conversation.prompts.verified}/${conversation.prompts.rows.length} | unknown ${conversation.prompts.unknown} | conflicts ${conversation.prompts.errors.length}`,
    `  Directed lines ${JSON.stringify(report.audit.directed)} | questions ${JSON.stringify(questions)} | decisions ${JSON.stringify(decisions.outcomes)}`,
    ...(rounds ? [
      `  Structured rounds checked at ${rounds.checked}/${rounds.commands} commands · ${rounds.extra} unexplained rounds in ${rounds.gaps.length} gaps · ${rounds.regressions} regressions · ${rounds.unknown} unknown events`,
      ...rounds.gaps.slice(0, 4).map(g => `    ${g.agent} · next command at tick ${g.tick} in round ${g.observed}, expected ${g.expected}`),
    ] : []),
    ...(actions.bedRises.summary.total ? [`  Gets up from bed · ${actions.bedRises.summary.afterRest} after rest · ${actions.bedRises.summary.afterWalk} after walking in · ${actions.bedRises.summary.alreadyUp} already up · ${actions.bedRises.summary.unknown} unknown`] : []),
    ...(actions.trips.summary.submitted ? [`  World travel requests · ${actions.trips.summary.accepted} accepted · ${actions.trips.summary.rejected} refused · ${actions.trips.summary.unknown} unknown`] : []),
    ...(handling.recorded ? [`  Object and account actions ${handling.confirmed}/${handling.recorded} linked · ${handling.multiple}/${handling.bins} actor-ticks with several · ${handling.newRound}/${handling.extra} extra in later responses · tick duration ${handling.resolutionSec ?? "unknown"} s`] : []),
    ...(retries.acceptedMoves ? [`  Additional movements in one decision and tick ${retries.additionalMoves}/${retries.comparableMoves} comparable · ${retries.acceptedMoves} accepted`] : []),
    ...(retries.refused ? [`  Same refusal in one tick ${retries.repeatedRefusals}/${retries.comparable} comparable · ${retries.refused} refusals · ${retries.alsoOpen} also open-offer retries`] : []),
    ...(offers.opportunities ? [`  Two personal offers ${offers.personal}/${offers.opportunities} possible pairs · ${offers.personalShown} earlier phrases shown · ${offers.alreadyOffered} previously offered by second speaker`] : []),
    ...(decisions.reconsidered ? [`  Decisions prompted to reconsider speech after an action failed: ${decisions.reconsidered}`] : []),
    `  Body frames ${activity.frames ?? "unknown"}/${activity.expectedFrames ?? "unknown"} | tasks ${JSON.stringify(activity.outcomes)} | refused ${actions.commands.explicit.refused}/${actions.commands.explicit.total} explicit · ${actions.commands.inferred.refused}/${actions.commands.inferred.total} inferred`,
    ...(activity.workSessions.attention.onset.eligible ? [
      `  Routine wake by 440s · ${activity.workSessions.attention.onset.routine}/${activity.workSessions.attention.onset.eligible} eligible plans · ${activity.workSessions.attention.onset.stopped} early stops · ${activity.workSessions.attention.onset.absentEvidence} uncertain`,
    ] : []),
    ...(activity.workSessions.starts ? [
      `  Flexible activities ${activity.workSessions.starts} starts · ${activity.workSessions.excluded} unverified · ${activity.workSessions.joined} touching periods joined into ${activity.workSessions.sessions.length} sessions`,
      `  During work ${activity.workSessions.attention.prompted}/${activity.workSessions.attention.periods.length} periods with a further wake · ${activity.workSessions.attention.routine} with a routine wake · ${activity.workSessions.attention.missingSource} with missing source`,
    ] : []),
    ...(activity.timing.choice || activity.timing.remaining ? [`  Activity durations ${JSON.stringify(activity.timing)}`] : []),
    ...activity.durations.filter(r => /^eat\b/.test(r.label) || r.default.commonCount >= 3).map(r =>
      `  ${r.label} · ${r.starts} starts by ${r.people} people · ${r.default.n ? r.default.commonCount + "/" + r.default.n + " defaults at " + r.default.commonSec + "s" : "no recorded defaults"} · ${r.choice.n} chosen · ${r.remaining.n} resumed · ${r.completedActive.n} complete${r.completedActive.n ? " (median active " + r.completedActive.p50 + "s)" : ""} · ${r.interrupted.n} interrupted · ${r.censored} cut off · ${r.excluded} unverified`),
    ...activity.meals.opportunities.map(r => `  ${r.clock} ${r.agent} idle near ${r.firstEater} eating for ${r.observedSec}s · ${r.status} · ${r.visibleTaskSec !== null ? "shown in " + r.visibleTaskSec + "s" : r.firstPromptSec !== null ? "next prompt in " + r.firstPromptSec + "s" : r.sameTickPrompt ? "same-tick prompt" : "no prompt"}`),
    ...(activity.meals.intervals.length ? [`  Shared eating ${activity.meals.sharedSec}s in the same room, ${activity.meals.allPresentEatingSec}s with everyone present eating`] : []),
    ...activity.meals.company.slice(0, 6).map(r => `    ${r.clock} ${r.agent} ate with company for ${r.seconds}s · ${r.withAnotherEaterSec}s with another eater · ${r.prompts} prompts · ${r.lines} lines · ${r.waits} waits`),
    ...(actions.recovery.eligible ? [
      `  Over ${actions.recovery.thresholdSec}s without a new prompt after refusal ${actions.recovery.delayed.length}/${actions.recovery.evaluable} evaluable | ${actions.recovery.unknownAtThreshold} cut off before threshold`,
      ...actions.recovery.delayed.slice(0, 3).map(r => `    ${r.clock} ${r.agent} ${r.verb} ${r.item} — ${r.nextPromptSec === null ? "at least " : ""}${r.observedSec}s${r.recipientOutcome?.afterSec != null ? ", recipient " + r.recipientOutcome.kind + " at +" + r.recipientOutcome.afterSec + "s" : ""}`),
    ] : []),
    ...(review.visitorPauses.rows.length ? [
      `  After speaking at another household’s door · ${review.visitorPauses.long}/${review.visitorPauses.observed} observed pauses of at least 180s · ${review.visitorPauses.cutoff} cut short`,
      ...review.visitorPauses.rows.filter(r => (r.status === "observed" || r.status === "cutoff") && r.seconds >= 180).map(r =>
        `    ${r.clock} ${r.agent} · ${r.seconds}s to ${r.next ? "next prompt" : "cutoff"} · ${r.source}${r.departure ? " · chose to move on" : ""}`),
    ] : []),
    `  Longest awake gaps without observed activity ${activity.longestUnobserved.slice(0, 3).map(g => g.agent + " " + g.seconds + "s").join(", ") || "none recorded"}`,
    ...(checkout.attempts.length ? [`  Checkout payments ${checkout.attempts.filter(a => a.amount !== null).length}/${checkout.attempts.length} attempts | shelf totals observed ${checkout.attempts.filter(a => a.pickedTotal !== null).length} | item prices verified ${checkout.attempts.filter(a => a.status === "verified").length} | opening accounts ${checkout.openingAccounts ?? "unknown"} | contradictions ${checkout.errors.length}`] : []),
    ...([["speech", embodiment.locations.speech], ["item placement or pickup", embodiment.locations.transfers],
      ["direct handoff", embodiment.locations.handoffs]] as const).flatMap(([label, r]) =>
      r.total ? [`  Home ${label} · room comparable in ${r.current}/${r.total} settled frames (${r.currentDifferent} differ), ${r.earlier} prior frames only (${r.earlierDifferent} differ), ${r.unknown} unknown`] : []),
    `  Body contradictions ${embodiment.errors.length} | journeys ${embodiment.trips.length} (${embodiment.noProgress.length} without measured progress, ${embodiment.unseenTravel.length} without visible travel) | receipts ${transfers.records.filter(x => x.status === "received").length}/${transfers.records.length} | repeated open offers ${transfers.repeatedOffers.length}`,
    ...(transfers.deliveries.recorded ? [`  Reservation marks checked at checkout ${checkout.attempts.reduce((n, a) => n + (a.marks ?? 0), 0)} | named goods handled ${transfers.deliveries.checked}`] : []),
    ...transfers.portable.books.map(r => `    ${r.clock} ${r.agent} read · book ${r.recorded ? r.toolId : "unrecorded"}`),
    ...transfers.portable.devices.map(r => `    ${r.clock} ${r.agent} used a laptop · device ${r.recorded ? r.toolId : "unrecorded"}`),
    ...transfers.portable.supplies.map(r => `    ${r.clock} ${r.agent} cut cardboard · material ${r.recorded ? r.materialId : "unrecorded"}`),
    ...(transfers.portable.recorded ? [`  Portable items ${transfers.portable.tools.length} | custody and use checks ${transfers.portable.checked} | conflicts ${transfers.portable.errors.length}`] : []),
    ...embodiment.stalls.slice(0, 5).map(r => `    ${r.hold?.clock} ${r.agent} stopped for ${r.hold?.seconds}s toward ${r.destination} (${r.hold?.reason || "reason unrecorded"}, ${r.unresolved ? "still stopped at cutoff" : r.status})`),
    ...(portions.claims.length || portions.displays.length ? [
      `  Kitchen portions · ${portions.claims.filter(c => c.explicit).length}/${portions.claims.length} reservations recorded at start · ${portions.errors.length} conflicts · ${portions.displays.filter(d => d.excess).length}/${portions.displays.length} displays above available stock`,
      ...portions.displays.filter(d => d.excess).slice(0, 4).map(d => `    ${d.clock} ${d.agent} saw ${d.listed} ready · at most ${d.available} available · ${d.confirmed ? "confirmed" : "inferred from later consumption"}`),
    ] : []),
    ...storage.withdrawals.slice(0, 6).map(r => `    ${r.clock} ${r.agent} takes ${r.count} × ${r.item} from pantry · ${r.valid ? "verified" : "conflict"}`),
    ...review.shelfSequence.credits.slice(0, 8).map(r => `    ${r.credited} ${r.agent} credited ${r.from} (${r.reference}) · ${r.hints.map(h => h.item + " picked " + h.picked + " · remark " + h.clock).join(", ")}`),
    ...review.shoppingVariants.slice(0, 8).map(r => `    ${r.clock} ${r.agent} · ${r.expected} ${r.product} with ${r.from} · ${r.paid} ${r.labels.join(", ")} · ${r.status}${r.otherLabel ? " · different recipient label" : ""}`),
    ...review.shoppingFollowup.slice(0, 8).map(r => `    ${r.clock} ${r.agent} · ${r.product} · ${r.via} with ${r.from} · ${r.status}${r.declined ? " · decline at " + r.declined : ""}${r.laterPurchase ? " · later purchase " + r.laterPurchase : ""}`),
    ...review.repeatShopping.rows.slice(0, 6).map(r => `    ${r.clock} ${r.buyer} picks ${r.item} again after ${r.storedBy} put it away · ${r.paid ? "later purchase recorded" : "no later purchase recorded"}`),
    ...(storage.rows.length ? [`  Unpacking — ${storage.verified}/${storage.required} identified pantry transfers verified, ${storage.rows.length} completed tasks`] : []),
    ...storage.rows.slice(0, 6).map(r => `    ${r.clock} ${r.agent} — ${r.status}, packages ${r.unpackedUnits}, inventory added ${r.pantryUnits}${r.expectedUnits === null ? "" : " of " + r.expectedUnits + " expected units"}`),
    ...(itemHistory.length ? [`  Last matched event for bought goods and accepted cups ${JSON.stringify(inventory)} (by label)`] : []),
    ...itemHistory.filter(b => b.note || (b.source === "cup" && b.last === "received")).slice(0, 5).map(b => {
      const last = b.steps.at(-1);
      return `    ${b.item} ${b.note} — ${last?.clock} ${last?.kind} at ${last?.place}, ${b.observedAfterSec}s to cutoff`;
    }),
    ...review.drinkReadiness.slice(0, 8).map(r => `    ${r.clock} ${r.agent} · ${r.drink} ${r.wording} · preparation ${r.preparation} · ${r.observedBeforeSec}s observed before line`),
    `  Future wording in three consecutive turns ${conversation.futureSequences.summary.triples}/${conversation.futureSequences.summary.opportunities} local triples · ${conversation.futureSequences.summary.runs} sequences`,
    `  Both people reused wording ${conversation.repeatedPairs.rows.length}/${conversation.repeatedPairs.opportunities} opportunities · ${conversation.repeatedPairs.rows.filter(r => r.allShown).length} with three clear lines shown in time · ${conversation.repeatedPairs.unlocated} lines outside room or time coverage`,
    `  Same speaker reused six words within five minutes ${conversation.repeatedPhrases.rows.length}/${conversation.repeatedPhrases.opportunities} with earlier opportunity · ${conversation.repeatedPhrases.eligible}/${conversation.repeatedPhrases.lines} lines long enough`,
    ...(review.namedListeners.forms.length ? [`  Spoken address for review ${review.namedListeners.forms.length}/${review.namedListeners.spoken} lines`] : []),
    ...review.namedListeners.forms.slice(0, 8).map(r => `    ${r.clock} ${r.agent}${r.self ? " · own name" : ""}${r.handle ? " · spoken @handle" : ""}`),
    ...(review.namedListeners.reception.length ? [`  Spoken names for review ${review.namedListeners.review.length}/${review.namedListeners.reception.length} · no words recorded for that person`] : []),
    ...review.namedListeners.review.slice(0, 8).map(r => `    ${r.clock} ${r.agent} named ${r.listener} · ${r.band} · ${r.position} · ${r.others.length} others caught words`),
    `  Visible lines for review ${review.visibleText.rows.length}/${review.visibleText.checked} · speech, messages and posts`,
    ...review.visibleText.rows.slice(0, 8).map(r => `    ${r.clock} ${r.agent} · ${r.kind} · ${r.issue}`),
    `  Review cues — repeated failed pickups ${review.pickupRetries.length}, interface language after refusal ${review.interfaceSpeech.length}, whereabouts after contact ${review.whereabouts.length}`,
    ...(texts.timing.pendingSpeech.length ? [`  Speech during outgoing drafts ${texts.timing.pendingSpeech.length}, possible send claims ${texts.timing.pendingSpeech.filter(r => r.claim).length} (review only)`] : []),
    ...texts.timing.pendingSpeech.filter(r => r.claim).slice(0, 5).map(r => `    ${r.clock} ${r.agent} · draft to ${r.to}, ${r.terminal === "phone" ? "sent" : r.terminal === "phone-cancel" ? "cancelled" : "outcome unknown"} ${r.terminalClock ?? ""}`),
    ...(texts.records.length ? [`  Texts sent ${texts.records.length}, verified presentations ${texts.records.filter(r => r.status === "presented").length}, unverified inbox receipts ${texts.records.filter(r => r.status === "unverified-read").length}, unknown ${texts.records.filter(r => r.status === "unknown").length}, no recorded presentation ${texts.records.filter(r => r.status === "no-presentation-recorded").length}, inconsistencies ${texts.errors.length}, unlinked presentations ${texts.unlinked}`] : []),
    `  Wait actions ${review.waitClocks.waits} · with a target ${review.waitClocks.named} · clock time ${review.waitClocks.rows.length}`,
    ...review.waitClocks.rows.map(r => `    ${r.clock} ${r.agent}${r.nextDay ? " · next day (" + r.markedTomorrow + " reminders marked tomorrow)" : ""} · reminder on ${r.shownEarly}/${r.early} intervening prompts · ${r.unmarkedEarly} unmarked · ${r.unknownEarly} unknown · ${r.conflicts} conflicts · ${r.afterSec === null ? r.status : "prompt " + r.afterSec + "s after due · " + r.atDue}`),
    `  Phrases reused with a third person after 30–1800s ${review.repeatedDetails.links.length} / ${review.repeatedDetails.withLaterAddress} possible · ${review.repeatedDetails.delivered} verified at addressee · ${review.repeatedDetails.distinct} distinct`,
    ...review.repeatedDetails.links.slice(0, 6).map(r => `    ${r.first} ${r.from} to ${r.via} “${r.detail}” · presented ${r.presented} · ${r.clock} ${r.via} to ${r.to} · presented ${r.presentedAgain ?? "unverified"}`),
    ...review.textsAfterContact.slice(0, 3).map(r => `    ${r.clock} ${r.agent} texted ${r.to} — ${r.text.slice(0, 105)} | ${r.contact.clock} ${r.contact.agent} at ${r.contact.place} — ${r.contact.text.slice(0, 105)}`),
    ...conversation.repeatedOpenings.rows.slice(0, 5).map(r => "    " + r.clock + " " + r.agent + " repeated a " + r.kind + " to "
      + r.to + " from " + r.firstAt + " · " + r.opening.band + " then " + r.repeat.band
      + (r.repeat.formShown === false ? " · repeated wording incomplete" : "")
      + (r.repeat.as === "someone" ? " · repeat unattributed" : "")
      + (r.reply?.as === "someone" ? " · return unattributed" : "")
      + (r.reply ? " · return at " + r.reply.at + " · " + r.reply.band + (r.reply.shownWords === null
        ? " · prior exposure unverified" : " · shown " + r.reply.shownWords + "/" + r.reply.spokenWords + " words") : " · no linked return")),
    ...review.recurringQuestions.slice(0, 3).map(r => `    ${r.clock} ${r.agent} question to ${r.to} shares “${r.shared.join(", ")}” with one at ${r.earlierAt} and a response at ${r.responseAt} (hearing ${r.replyHeard})`),
    ...review.doors.overlaps.slice(0, 4).map(r => `    ${r.clock} ${r.place} · bathroom shared by ${r.people.join(" and ")} for ${r.seconds}s`),
    ...review.doors.attempts.slice(0, 4).map(r => `    ${r.clock} ${r.agent} · bathroom shut${r.supplied ? " · identified " + r.supplied : ""} · ${r.until - r.t}s to ${r.stop}`),
    ...review.mediaReferences.slice(0, 4).map(r => `    ${r.clock} ${r.agent} — ${r.text.slice(0, 110)} | related text shown ${r.presentedAt} from ${r.from} — ${r.message.slice(0, 130)}`),
    ...review.shoppingRequests.slice(0, 6).map(r => `    ${r.clock} ${r.agent} bought ${r.item} for ${r.name} · ${r.latest?.stance ?? "unknown"} at purchase · ${r.outcome}${r.storedAt ? " at " + r.storedAt : ""}${r.later ? " · later " + r.later.clock + " " + r.later.stance : ""}`),
    ...review.outsidePlans.slice(0, 6).map(r => `    ${r.clock} ${r.agent} planned to wait outside · ${r.outsideSec}s there in ${r.observedSec}s to ${r.stop}`),
    ...review.indoorWalks.decisions.filter(r => r.outcome === "no prompt").slice(0, 6).map(r => `    ${r.clock} ${r.agent} crossed to ${r.spot}${r.interrupted ? " from " + r.interrupted : ""} · no prompt recorded in 30s after timer`),
    ...review.conversationAfterMove.filter(r => r.stillSec >= 30).slice(0, 6).map(r => `    ${r.clock} ${r.agent} spoke after choosing ${r.spot} · ${r.stillSec}s without activity shown outside known travel · ${r.censored ? "recording ends" : r.nextPromptSec + "s to next prompt"}`),
    ...review.checkoutWindows.flatMap(r => r.afterWait.map(g => "    " + g.clock + " " + r.agent + " waited at checkout after payment"
      + (g.specified ? " with a stated goal" : " without a stated goal") + " · " + g.seconds + "s to next prompt · " + g.source
      + (g.delaySec === null ? "" : " scheduled " + g.delaySec + "s") + (g.lateSec === null ? "" : " · " + g.lateSec + "s past due")
      + " · " + g.otherShoppers + " other shoppers observed at start · " + g.salesDuring + " verified sales to others during wait")),
    ...review.checkoutWindows.map(r => "    " + r.clock + " " + r.agent + (r.phase === "paid" ? " paid" : " stepped away from checkout")
      + " · " + r.atTillSec + "s at till · " + r.outsideSec + "s outside · " + r.waits + " waits · " + r.prompts + " prompts"
      + " · longest gap between prompts or observation ends " + r.longestWithoutPromptSec + "s · " + r.stop),
    ...review.households.flatMap(h => h.intervals.map(p => "    " + p.clock + " · " + h.child + " at " + h.home
      + (p.state === "away" ? " · other residents away" : " · another resident at threshold") + " for " + p.seconds + "s"
      + (p.after === "cutoff" ? " · cut off" : "") + (p.visitorsSeenInside.length ? " · visitor recorded inside during interval" : ""))),
    ...review.rooms.crossings.map(r => "    " + r.clock + " · " + r.entrant + " entered the " + r.room + (r.arrivalFirst ? " before " : " after ") + r.agent
      + " left on the same tick · entry cue " + (r.shown === null ? "unknown" : r.shown ? "shown" : "absent")),
    ...(review.publicSound.events.length || review.publicSound.mentions.length || review.publicSound.actions.length ? [
      `    Street applause · ${review.publicSound.events.length} logged events · ${review.publicSound.mentions.length} spoken mentions · ${review.publicSound.actions.length} action starts`,
      ...review.publicSound.events.map(e => `    ${e.clock} · ${e.notices.filter(n => n.prompt).length} of ${e.notices.length} in range received a prompt · ${e.notices.filter(n => n.afterPrompt).length} began applauding after the prompt`),
    ] : []),
    ...review.groceryMentions.slice(0, 8).map(r =>
      `    ${r.mention.clock} ${r.mention.from} · ${r.mention.stance} ${r.mention.product} · ${r.agent} bought ${r.item} at ${r.clock} · quoted at payment ${r.atPayment ?? "unknown"} · pickup ${r.ambiguous ? "ambiguous" : r.receipt ?? "unseen"}${r.other ? " · similar item from " + r.other.agent + " at " + r.other.clock : ""}`),
    ...(transfers.cash.checked || transfers.cash.unknown ? [
      `    Cash · ${transfers.cash.records.length} requests matched to logs · ${transfers.cash.unknown} unresolved · ${transfers.cash.errors.length} conflicts`,
    ] : []),
    ...review.receivedCosts.slice(0, 6).map(r =>
      `    ${r.clock} ${r.agent} to ${r.recipient} · traced goods ${r.sum === null ? "unpriced" : "$" + r.sum} · cash received back ${r.cash.map(c => c.amount).join(", ") || "unseen"} in ${r.observedSec}s${r.nextLine ? " · next line “" + r.nextLine.text + "”" : ""}`),
    ...review.itemRequests.slice(0, 5).map(r => `    ${r.clock} ${r.agent} · ${r.form} to ${r.to} for ${r.item} · ${r.delivery} · ${r.status} ${r.receipt ? r.receipt.clock : r.observedAfterSec + "s to " + r.stop}`),
    ...review.itemRequests.filter(r => r.laterMentions.length).slice(0, 4).map(r => {
      const last = r.laterMentions.at(-1);
      return `    ${r.item} requested at ${r.clock} · ${r.firstAddressBack?.clock} ${r.firstAddressBack?.agent} “${r.firstAddressBack?.text.slice(0, 100)}” · ${last?.clock} ${last?.agent} “${last?.text.slice(0, 130)}”`;
    }),
    ...review.doorstepAccounts.map(r => `    ${r.clock} ${r.agent} reported leaving ${r.product} · ${r.status}`
      + r.drops.map(d => ` · ${d.clock} ${d.agent} at ${d.place} (${d.receivedBy ? "pickup by " + d.receivedBy : "pickup unseen"})`).join("")),
    ...review.afterMeals.map(r => `    ${r.clock} ${r.agent} said “${r.phrase}” · ${r.participants.map(p =>
      p.agent + " " + (p.finished ? "finished " + p.finished + ", next prompt " + (p.prompt ?? "unseen") + ", next speech " + (p.spoken ?? "unseen") : p.status)).join(" · ")}`),
    ...review.planStarts.filter(r => r.activity || r.when === "immediate" || r.other).slice(0, 5).map(r => `    ${r.clock} ${r.agent} · ${r.when} wording · ${r.activity ?? "task mapping unknown"} · ${r.first ? "next " + r.first.label + " after " + r.first.afterSec + "s" : "no new task in " + r.observedAfterSec + "s"}${r.activity ? " · matching starts " + r.starts + " · completed " + r.completions + " · interrupted " + r.interruptions + (r.fullWindow ? "" : " · cut short") : ""}${r.other ? " · also " + r.other.agent + " " + r.other.clock : ""}`),
    ...review.taskMentions.slice(0, 5).map(r => `    ${r.clock} ${r.agent} mentioned ${r.activity} — ${r.attempts.map(a => a.start + " " + a.status + " " + (a.terminal ?? "")).join(", ") || "no related task in " + r.observedAfterSec + "s"}`),
    ...review.repeatedPreparation.slice(0, 3).map(r => `    ${r.clock} ${r.agent} completed ${r.label} again after ${r.priorAt}${r.interveningPurchaseOrReceipt ? " with new items" : ""}`),
    ...review.returnedItems.pairs.flatMap(r => r.later.filter(l => l.start).map(l =>
      `    ${l.clock} ${r.agent} mentions starting after returning ${r.item} to ${r.to} at ${r.clock}${r.itemId ? "" : " (label only)"}${l.correction ? " · possible correction at " + l.response?.clock : ""}`)),
    ...(review.householdTiming ? [`  Across homes · ${review.householdTiming.tasks.matches.length} matching starts from ${review.householdTiming.tasks.aligned} aligned task pairs · ${review.householdTiming.episodes.matches.length} matching exchanges followed by work from ${review.householdTiming.episodes.aligned} aligned pairs (review only)`] : []),
    ...review.speechAfterRefusal.slice(0, 5).map(r => `    ${r.clock} ${r.agent} spoke after failed ${r.verb} ${r.item}${r.to ? " to " + r.to : ""} in the same turn — ${r.text.slice(0, 120)}`),
    ...review.pickupHistory.slice(0, 3).map(r => `    ${r.clock} ${r.place} — ${r.attempts} failed pickups in ${r.durationSec}s across labels [${r.names.join(", ")}] · ${r.next ? r.next.clock + " " + r.next.agent + " " + r.next.kind + " " + r.next.item : "no later handling seen within 30m or cutoff"}`),
    ...review.taskRepetition.routines.flatMap(r => r.next ? [
      `    ${r.next.clock} ${r.agent} started ${r.activity} again ${r.next.afterSec}s after finishing · ${r.next.status}`
      + ` · completion cue in ${r.prompts.notices + r.prompts.reminders}/${r.prompts.recorded} recorded prompts`
      + (r.next.completionInPrompt === null ? " · start prompt unknown" : r.next.completionInPrompt ? " · present at start" : " · absent at start"),
    ] : []),
    ...review.taskRepetition.series.slice(0, 3).map(r => `    ${r.clock} ${r.agent} started ${r.label} ${r.starts} times · start gaps ${r.startIntervals.join(", ")}s`),
    ...review.taskRepetition.restarts.slice(0, 3).map(r => `    ${r.clock} ${r.agent} ${r.label} interrupted after ${r.spentSec}s · restarted ${r.restartedAt} · planned before/after ${r.firstBudgetSec ?? "?"}/${r.nextBudgetSec ?? "?"}s`),
    ...review.pickupRetries.slice(0, 3).map(r => `    ${r.clock} ${r.place} — ${r.attempts} failed pickups of ${r.item} by ${r.people.join(", ")} in ${r.durationSec}s`),
    ...review.interfaceSpeech.slice(0, 3).map(r => `    ${r.clock} ${r.agent} after ${r.verb} ${r.item} — ${r.text.slice(0, 120)}`),
    ...review.whereabouts.slice(0, 3).map(r => `    ${r.clock} ${r.agent} about ${r.other}, ${r.afterSec}s after contact — ${r.text.slice(0, 120)}`),
    ...(report.judgeErrors ?? []).map(s => "  Judge error — " + s),
    ...ev.results.map((r) => `  [${r.status.toUpperCase()}] ${r.id}: ${r.reason}`),
  ];
  for (const v of report.rubricVerdicts ?? []) {
    lines.push(`Rubric ${v.id} · judge rating ${v.overallScore === null ? "insufficient evidence" : v.overallScore + "/100"} (${Object.entries(v.ratings).map(([k, n]) => `${k}=${n ?? "—"}/5`).join(", ")})`,
      ...v.worstMoments.map(m => `  ${m.clock} [${m.criterion}] “${m.quote}” — ${m.why}`),
      ...v.fixes.map((f) => "  fix: " + f));
  }
  return lines;
}

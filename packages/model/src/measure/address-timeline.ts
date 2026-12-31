import type { SpeechLink } from "./word-comparison.ts";
import type { auditBehavior } from "./behavior-audit.ts";

export function addressTimeline<T>(audit: ReturnType<typeof auditBehavior>, pair: (event: { earlier: number; t: number }, label: string, link?: SpeechLink) => T) {
  const { review } = audit;
  const { repeatedWork } = audit.conversation;
  const work = (r: typeof repeatedWork.rows[number], future: "brief" | "phrase") =>
    pair(r, r.agent + (future === "brief" ? " · own future verb and word again" : " · repeated action phrase")
      + (r.additional ? " · no six-word hit" : "") + " · " + r.mentions + " mentions · explicit target " + r.target
      + " · both spans heard by " + (r.heard.join(", ") || "no verified listener")
      + (r.shown.length ? " · earlier span shown to " + r.shown.join(", ") : "")
      + (r.task ? " · task started between lines" : " · no task start recorded between lines"),
    r.additional ? { ...r, future } : undefined);
  // The two rules can select different earlier lines for one later line.
  const links = new Map(repeatedWork.rows.map(r => [r.line, r.source]));
  return [
    ...audit.transfers.offerWindows.withdrawn.map(r => pair(r, r.agent + " · offered " + r.item + " to " + r.to
      + " · " + r.withdrawal?.reason + " in the same decision"
      + (r.recipientWoke ? " · recipient woke first" : " · no intervening recipient wake")
      + (r.nextWakeSec === null ? " · no later wake recorded" : " · next recipient wake after " + r.nextWakeSec + "s"))),
    ...audit.conversation.futureSequences.rows.map(r => pair(r,
      r.agents.join(", ") + " · future wording in " + r.turns.length + " consecutive turns · " + r.room
      + " · " + r.turns.filter(t => t.opening).length + " agreement openings"
      + " · " + r.shown.filter(x => x !== null).length + "/" + r.shown.length + " clear lines shown before the next speaker"
      + " · " + r.attempts.length + " physical attempts by participants between turns, " + r.attempts.filter(a => !a.ok).length + " refused")),
    ...review.conversationPauses.mixed.rows.filter(r => r.status === "quiet").map(r => pair(r,
      r.agent + " · " + r.prior.join(" + ") + " before speaking" + (r.future ? " · future wording" : "")
      + " · " + r.observedSec + "s after " + (r.estimated ? "estimated " : "") + "speech end with no new input or activity shown"
      + " · " + (r.through === "end" ? "recording ended" : r.through === "prompt" ? "next prompt" : "observation ended"))),
    ...audit.actions.handlingRounds.rows.map(r => pair(r, r.agent + " · " + r.steps.length + " object or account actions in one tick"
      + " · " + r.steps.map(s => s.kind + " #" + s.seq).join(", ")
      + " · " + r.transitions.filter(t => t === "newRound").length + " in later model responses"
      + " · " + (audit.actions.handlingRounds.summary.resolutionSec ? audit.actions.handlingRounds.summary.resolutionSec + "s per tick" : "tick duration unknown"))),
    ...audit.actions.handlingRounds.adjacent.map(r => pair(r, r.agent + " · object or account actions one second apart · events " + r.first + " and " + r.next)),
    ...audit.actions.personalTransfers.rows.map(r => pair({ earlier: r.laterMatch?.t ?? r.t, t: r.t },
      r.agent + " · transfer to " + (r.party || "unknown recipient") + " · ledger event " + (r.seq ?? "unknown")
      + (r.previous === null ? "" : " · same payment again after event " + r.previous)
      + (r.laterMatch ? " · same amount to this account " + r.laterMatch.gapSec + "s later"
        + (r.laterMatch.newInput ? " · new input in between" : " · no new input recorded") : "")
      + (r.afterCheck ? " · immediately after checking the balance" : "")
      + (r.command === null ? " · no verified matching command" : " · command " + r.command))),
    ...audit.actions.immediateRetries.displays.filter(r => r.laterTick).map(r => pair(r,
      r.agent + " · same account display in consecutive responses to one decision · events " + r.first + " and " + r.next)),
    ...audit.actions.immediateRetries.refusals.map(r => pair(r,
      r.agent + " · same refusal · " + r.verb + " with unchanged arguments · events " + r.first + " and " + r.next)),
    ...repeatedWork.rows.map(r => work(r, "brief")),
    ...repeatedWork.phrase.rows.filter(r => !r.line || !r.source || links.get(r.line) !== r.source).map(r => work(r, "phrase")),
    ...audit.conversation.sharedWording.actionPhrase.rows.filter(r => r.personal).map(r => pair(r,
      r.from + " then " + r.agent + " · two personal offers · "
      + (r.shown ? "earlier phrase shown" : "no verified earlier phrase")
      + (r.prior ? " · second speaker had already mentioned this job" : ""),
    { ...r, future: "phrase" })),
    ...audit.conversation.sharedWording.sameWork.rows.map(r => pair(r, r.agent + " · same verb and object word as "
      + [...new Set(r.sources.map(s => s.agent))].join(", ") + (r.fresh ? " · new for speaker in window" : " · also used earlier")
      + (r.whole ? " · earlier wording shown" : " · no verified complete phrase"))),
    ...audit.conversation.sharedWording.firstPerson.rows.map(r => pair(r, r.agent + " · same first-person future wording as "
      + [...new Set(r.sources.map(s => s.agent))].join(", ") + (r.fresh ? " · new for speaker in window" : " · also used earlier")
      + (r.whole ? " · earlier phrase shown" : " · no verified complete phrase"))),
    ...audit.conversation.sharedWording.several.rows.map(r => pair(r, r.agent + " · " + r.voices + " speakers used the same six words"
      + (r.identical ? " · full line at least three times" : "") + " · earlier phrase verified from " + (r.access.join(", ") || "no source")
      + " · whole line clear from " + (r.whole.join(", ") || "no source"))),
    ...audit.conversation.questionAccess.rows.filter(r => r.partial && r.directed).map(r => pair(r,
      r.agent + " to " + r.listener + " · question " + r.part + " · " + r.access + " · " + r.certain + "/" + r.words
      + " words certain · question mark " + r.marker + " · shown at " + r.shown)),
    ...audit.conversation.speechOverlap.delivery.rows.filter(r => r.timing === "afterSpeech" || r.timing === "afterPrompt").map(r => pair(r,
      r.next + " got " + r.first + "’s words after " + (r.timing === "afterSpeech" ? "starting to speak" : "the prompt")
      + (r.earlierLines?.length ? " · earlier line from the same person in the prompt" : ""))),
    ...audit.conversation.speechOverlap.cues.rows.filter(r => r.words >= 8).map(r => pair(r,
      r.agent + " spoke " + r.words + " words after a cue of ongoing speech at " + r.cue + " · " + r.others + " other voice(s)")),
    ...audit.conversation.sharedWording.heard.rows.flatMap(r => r.sources.filter(p => p.across || p.other).map(p =>
      pair({ earlier: p.t, t: r.t }, r.agent + " reused " + (p.identical ? "a line" : "six words") + " from " + p.agent + " · shown at " + p.shown
        + (p.across ? " · different locations" : "") + (p.other ? " · addressed to " + p.other + " · " + (p.targetBand ?? "unknown") : "")))),
    ...audit.conversation.sharedWording.rows.map(r => pair(r, r.agent + " shared wording with another speaker"
      + r.sources.map(p => " · " + p.agent + " at " + p.clock + (p.identical ? " · whole line" : " · six words")
        + (p.shown ? " · shared words shown at " + p.shown : " · prior exposure unverified")).join(""))),
    ...audit.conversation.repeatedPairs.rows.map(r => pair(r, r.agent + " and " + r.other + " both reused wording"
      + (r.exact ? " · both lines repeated in full" : "") + (r.gap === null ? "" : " · prior local onset " + r.gap + "s earlier")
      + " · " + r.cues.filter(Boolean).length + "/3 clear lines shown before the next turn")),
    ...audit.conversation.repeatedPhrases.rows.map(r => pair(r, r.agent + (r.identical ? " repeated a line" : " repeated six words")
      + " after " + r.afterSec + "s" + r.audience.map(a => " · " + a.id + " " + a.initial + " → " + a.later
        + (a.shown ? " · earlier cue " + a.shown : "") + (a.returned ? " · intervening speech shown to speaker from " + a.returned : "")).join(""), r)),
    ...review.phoneAccess.rows.map(r => pair(r, r.agent + " · missing phone wording at " + r.clock
      + " · used a phone " + r.gapSec + "s " + (r.before ? "before" : "after") + " · ownership unknown")),
    ...review.familyAddress.toChild.map(r => pair({ earlier: r.t, t: r.t }, "Family title · " + r.agent + " to "
      + r.to + " (" + r.title + ") · listed as child in " + r.home + " · " + (r.heard ?? "no recorded receipt"))),
    ...review.familyAddress.rows.map(r => pair(r, "Family title · " + (r.change === "listener" ? "different recipient"
      : r.change === "title" ? "different title" : "addressed each other") + " · "
      + [r.first, r.last].map(c => c.agent + " to " + c.to + " (" + c.title + ")").join(" → "))),
    ...review.namedListeners.forms.map(r => pair(r, r.agent + (r.self ? " addressed own name" : "") + (r.handle ? " used spoken @handle" : "") + " · review")),
    ...review.namedListeners.review.map(r => pair(r, r.agent + " named " + r.listener
      + " · " + r.band + " · " + r.position + (r.others.length ? " · others heard words" : ""))),
    ...review.namedListeners.rows.filter(r => r.role === "additional").map(r => pair(r,
      r.agent + " named " + r.listener + " while addressing " + r.to + (r.called ? " · called" : " · no recorded call")
      + (r.afterSec === null ? " · no verified prompt in " + r.observedSec + "s" : " · shown after " + r.afterSec + "s"))),
    ...review.plansAfterWork.rows.map(r => pair(r, r.agent + " · proposed " + r.activity + " after " + r.afterSec
      + "s since completing it here · " + r.form + " wording · " + r.wakes + " intervening wakes"
      + (r.elsewhere ? " including elsewhere" : "") + (r.anotherStartSec !== null ? " · started again " + r.anotherStartSec + "s later"
        : r.cutShort ? " · next minute cut short" : " · no matching start here in next minute"))),
    ...review.proposedPickups.renewals.rows.map(r => pair(r,
      r.agent + " · offered again after " + r.delaySec + "s · " + r.items.join(", ") + (r.exact ? " · identical line" : "")
      + " · clear both times " + (r.shared.join(", ") || "none recorded")
      + " · only later clear " + (r.added.join(", ") || "none recorded")
      + " · " + r.attempts.length + " physical attempts between lines"
      + (r.priority === null ? " · hearing uncertain" : r.priority ? " · review first" : ""))),
    ...review.proposedPickups.rows.flatMap(r => r.items.map(i => pair({
      earlier: r.earlier, t: Math.max(r.earlier, ...i.related.map(t => t.end?.t ?? t.t),
        ...[i.pickup, i.selection, i.purchase, i.refusal, i.again].map(e => e?.t ?? r.earlier)),
    }, r.agent + " · named pickup · " + i.item
      + (i.pickup ? " · taken after " + i.pickup.afterSec + "s" : "")
      + (i.selection ? " · selected after " + i.selection.afterSec + "s" : "")
      + (i.purchase ? " · paid after " + i.purchase.afterSec + "s" : "")
      + (i.refusal ? " · refused after " + i.refusal.afterSec + "s" : "")
      + i.related.map(t => " · " + t.action + " (" + t.via + ") after " + t.afterSec + "s, "
        + (t.status === "unobserved" ? "ending unobserved" : t.status + " at +" + t.endAfterSec + "s")).join("")
      + (i.again ? " · repeated after " + i.again.afterSec + "s" + (i.again.beforeResult ? " before any linked result" : "") : "")
      + (i.pickup || i.selection || i.purchase ? "" : " · no linked receipt or selection")
      + (r.fullWindow ? "" : " · cut short at " + r.observedAfterSec + "s")))),
    ...review.taskRepetition.fridge.rows.map(r => pair(r, r.agent + " · fridge checked again after " + r.gapSec
      + "s · displayed portion counts " + r.result + (r.otherTask ? " · other task between checks" : ""))),
    ...audit.conversation.afterUnheard.map(r => pair(r, r.agent + " · next speech " + r.gap + "s after unheard line"
      + (r.sameWords ? " · same exact words" : "") + (r.band === "unheard" ? " · no recorded listener again" : ""))),
    ...audit.embodiment.locations.destinations.map(r => pair(r, r.agent + " · room destination · "
      + (r.speaker === "here" ? "already in " + r.destination : r.destination + " · speaker " + r.speaker)
      + r.listeners.map(l => " · " + l.agent + " " + l.position + " (" + l.band + ")").join(""))),
    ...review.headingHome.map(r => pair(r, r.agent + " · heading home · "
      + (r.atHome === null ? "home unknown" : r.atHome ? "already at registered home" : "away from registered home"))),
    ...audit.conversation.addressedPlaces.rows.filter(r => r.location === "elsewhere").map(r => pair(r,
      r.agent + " addressed " + r.to + " in a different place · listener " + r.access + (r.bystander ? " · someone else heard words" : ""))),
    ...review.reportedMeals.rows.map(r => pair(r, r.agent + " · reports " + r.meal + " today"
      + (r.beforeNoon === null ? " · clock unknown" : r.review ? " · before noon, check context" : "")
      + (r.repeatAfterSec === null ? "" : " · repeated after " + r.repeatAfterSec + "s"))),
    ...audit.portions.readiness.map(r => pair(r, r.agent + " · " + r.meal + " ready · "
      + (r.unclaimedUpperBound === null ? "prepared stock unknown" : "up to " + r.unclaimedUpperBound + " unclaimed prepared portions")
      + (r.attempts.length ? r.attempts.map(a => " · " + a.agent + " " + a.label + " " + a.status + " " + a.elapsedSec + "s"
        + (a.visibleAtDecision ? " (shown in prompt)" : "")).join("") : " · no preparation seen in prior " + r.observedBeforeSec + "s"))),
    ...review.planStarts.map(r => pair(r,
      r.agent + " · " + r.when + " wording" + (r.activity ? " · " + r.activity : " · task mapping unknown")
      + (r.first ? " · next task " + r.first.label + " after " + r.first.afterSec + "s" : "")
      + (r.activity ? " · matching starts " + r.starts + " · completed " + r.completions + " · interrupted " + r.interruptions
        + (r.unresolved ? " · unknown outcome " + r.unresolved : "") + (r.fullWindow ? "" : " · cut short at " + r.observedAfterSec + "s") : "")
      + (r.other ? " · " + r.other.agent + " started " + r.other.label + " at " + r.other.clock : ""))),
  ];
}

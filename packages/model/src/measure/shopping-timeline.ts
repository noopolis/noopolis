import type { auditBehavior } from "./behavior-audit.ts";

export function shoppingTimeline<T>(audit: ReturnType<typeof auditBehavior>, pair: (event: { earlier: number; t: number }, label: string) => T) {
  const { review } = audit;
  return [
    ...audit.checkout.aisleTrips.rows.map(r => pair(r,
      r.agent + " · " + r.status + " aisle arrival · " + (r.from || "unknown origin") + " to " + r.to
      + (r.elapsedSec !== null ? " in " + r.elapsedSec + "s" : "") + (r.frameSec !== null ? " · first possible frame +" + r.frameSec + "s" : "")
      + (r.durationConflict ? " · announced " + r.announcedSec + "s, floor reference " + r.referenceSec + "s" : ""))),
    ...audit.checkout.aisleReach.rows.filter(r => r.status !== "elapsed").map(r => pair(r,
      r.agent + " · " + (r.status === "early" ? "early shelf pickup" : "shelf pickup in transit") + " · " + r.from + " to " + r.to
      + " · " + r.item + " at " + r.elapsedSec + "s · " + r.metres.toFixed(1) + " m · reference " + r.expectedSec + "s")),
    ...audit.checkout.visibility.unexpected.map(r => pair(r, r.agent + " · unexpected basket reference for " + r.viewer + " · " + r.reason)),
    ...audit.checkout.visibility.rows.map(r => pair(r, r.agent + " · basket change · " + (r.picked ? "picked " : "returned ") + r.item
      + " · " + r.viewer + (r.shown === true ? " shown at next decision" : r.shown === false ? " missing at next decision" : " presentation unverified"))),
    ...audit.checkout.selections.filter(s => s.source !== "shopper").map(s => pair(s, s.source === "release"
      ? s.by + " added " + s.item + " to " + s.agent + "’s basket by releasing a reservation"
      : s.agent + " · " + s.item + " in basket · choosing person unverified")),
    ...review.repeatShopping.rows.map(r => pair(r, r.buyer + " · picks " + r.item + " again after " + r.storedBy
      + " put it away · " + (r.paid ? "later purchase recorded" : "no later purchase recorded"))),
    ...audit.storage.withdrawals.map(r => pair(r, r.agent + " · takes " + r.item + " from pantry · " + (r.valid ? "verified" : "conflict"))),
    ...audit.storage.rows.map(r => pair({ earlier: r.t, t: r.t },
      r.agent + " unpacking · " + r.status + " · packages " + r.unpackedUnits + ", inventory added " + r.pantryUnits
      + (r.expectedUnits === null ? "" : " of " + r.expectedUnits + " expected units")
      + r.conversions.filter(c => c.expected !== c.credited).map(c => " · " + c.label + " " + c.credited + "/" + c.expected).join(""))),
    ...review.shelfSequence.rows.map(r => pair(r, r.agent + " picked " + r.item + " before " + r.from + " mentioned it at " + r.clock
      + (r.earlierMention ? " · earlier mention " + r.earlierMention : "") + " · pick with quote " + r.withPick + "/" + r.prompts)),
    ...review.shelfSequence.credits.map(r => pair(r, r.agent + " · later credit to " + r.from + " (" + r.reference + ") · "
      + r.hints.map(h => h.item + " picked " + h.picked + " · remark " + h.clock).join(", "))),
    ...review.shoppingVariants.map(r => pair(r, r.agent + " · " + r.expected + " " + r.product + " with " + r.from
      + " · " + r.labels.join(", ") + " · " + r.status + (r.later ? " · later mention " + r.later : "")
      + (r.otherLabel ? " · different recipient label" : ""))),
    ...review.shoppingFollowup.map(r => pair(r, r.agent + " · " + r.product + " · " + r.via + " with " + r.from + " · " + r.status
      + (r.declined ? " · later decline at " + r.declined : "") + (r.otherLabel ? " · different recipient label" : "")
      + (r.laterPurchase ? " · later purchase at " + r.laterPurchase : "") + (r.cutoff ? " · recording ended" : ""))),
    ...review.shoppingRequests.flatMap(r => [
      ...(r.latest ? [pair({ earlier: r.latest.t, t: r.t }, r.name + " · " + r.latest.stance + " · " + r.agent + " purchased " + r.item)] : []),
      ...(r.later ? [pair({ earlier: r.t, t: r.later.t }, r.name + " · " + r.later.stance + " after purchase of " + r.item)] : []),
      pair({ earlier: r.t, t: r.last }, r.item + " for " + r.name + " · " + r.outcome + (r.storedAt ? " · stored at " + r.storedAt : "")),
    ]),
    ...review.doorstepAccounts.flatMap(r => r.drops.map(d => pair({ earlier: d.t, t: r.t },
      r.agent + " reported leaving " + r.product + " · " + d.agent + " placed " + d.item + " at " + d.place
      + (d.receivedBy ? " · pickup by " + d.receivedBy : " · pickup unseen")))),
    ...review.groceryMentions.flatMap(r => [
      pair({ earlier: r.mention.t, t: r.t },
        r.mention.from + " · " + r.mention.stance + " " + r.mention.product + " · " + r.agent + " bought " + r.item
        + (r.atPayment === null ? "" : r.atPayment ? " · quoted at payment" : " · no exact quote at payment")
        + (r.echo ? " · buyer repeated the product" : "") + (r.ambiguous ? " · item identity uncertain" : "")
        + (r.related.length ? " · related purchases by " + [...new Set(r.related.map(s => s.agent))].join(", ") : "")),
      ...r.routes.filter(p => p.last.kind !== "purchased").map(p => pair({ earlier: r.t, t: p.last.t },
        r.agent + " · " + p.count + " × " + r.item + " · " + p.last.kind + " by " + p.last.agent + " at " + p.last.place
        + (p.release?.quoted === true ? " · exact quote at release" : p.release?.quoted === false ? " · no exact quote at release" : "")
        + (p.last.kind === "deposited" ? " · pickup unconfirmed" : ""))),
    ]),
    ...review.receivedCosts.map(r => pair({ earlier: r.t, t: r.nextLine?.t ?? r.question?.t ?? r.t },
      r.agent + " to " + r.recipient + " · traced goods " + (r.sum === null ? "unpriced" : "$" + r.sum)
        + (r.nextLine ? " · next line “" + r.nextLine.text + "”" : ""))),
  ];
}

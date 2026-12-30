import type { auditBehavior } from "./behavior-audit.ts";

export function addressTimeline<T>(audit: ReturnType<typeof auditBehavior>, pair: (event: { earlier: number; t: number }, label: string) => T) {
  const { review } = audit;
  return [
    ...review.namedListeners.forms.map(r => pair(r, r.agent + (r.self ? " addressed own name" : "") + (r.handle ? " used spoken @handle" : "") + " · review")),
    ...review.namedListeners.review.map(r => pair(r, r.agent + " named " + r.listener
      + " · " + r.band + " · " + r.position + (r.others.length ? " · others heard words" : ""))),
    ...review.namedListeners.rows.filter(r => r.role === "additional").map(r => pair(r,
      r.agent + " named " + r.listener + " while addressing " + r.to + (r.called ? " · called" : " · no recorded call")
      + (r.afterSec === null ? " · no verified prompt in " + r.observedSec + "s" : " · shown after " + r.afterSec + "s"))),
    ...review.planStarts.filter(r => r.first || r.other).map(r => pair(r,
      r.agent + " · " + r.when + " wording" + (r.activity ? " · " + r.activity : " · task mapping unknown")
      + (r.first ? " · next task " + r.first.label + " after " + r.first.afterSec + "s" : "")
      + (r.other ? " · " + r.other.agent + " started " + r.other.label + " at " + r.other.clock : ""))),
  ];
}

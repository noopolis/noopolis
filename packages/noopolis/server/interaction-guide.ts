import type { BehaviorAudit, ScreenplaySlice } from "@noopolis/model";

/** An index of public moments for a full observer review. A restricted slice must never
 * acquire context from outside its window. No action is inferred from the person's words. */
export function reviewGuide(audit: BehaviorAudit, slice?: ScreenplaySlice) {
  if (!slice?.observableOnly || slice.fromMinute !== undefined || slice.toMinute !== undefined
    || slice.maxLines !== undefined || slice.places?.length) return "";
  const rows = audit.review.taskMentions.filter(r => r.attempts.length).map(r => {
    const events = r.attempts.map(task => task.start + (task.active ? " (already under way)" : "") +
      " → " + (task.terminal ? task.terminal + " " : "") + task.status);
    return r.agent + " " + r.clock + " · possible " + r.activity + " · " + events.join(", ");
  });
  if (!rows.length) return "";
  return [
    "=== Time index for cross-checking only. Cite the original events. ===",
    "A speaker mentioned an activity with a similar recorded task in the next 15 minutes or already in progress.",
    "The two may be unrelated. Check actor, object and what happened later. Missing links have no meaning.",
    ...rows,
  ].join("\n");
}

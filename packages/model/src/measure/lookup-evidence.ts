import type { ActionEvent } from "./behavior-types.ts";

/** A lookup is not an outward action. Old runs use "acted" for every
 * successful read, including misses on sources that may never have existed. */
export function actionResolution(verbs: readonly ActionEvent[]) {
  const reads = verbs.filter(a => a.verb === "read");
  const choices = verbs.filter(a => a.verb !== "read");
  let empty = 0, content = 0, unavailable = 0, unverified = 0, conflict = false;
  for (const r of reads) {
    const status = r.read?.status;
    const noResults = /^Nothing (in [\s\S]+|new)\.$/u.test(r.result);
    if (!status) unverified++;
    if (status && (status !== (r.ok ? noResults ? "empty" : "content" : "unavailable")
        || !r.result.trim() || (!r.ok && noResults)
        || (status === "content" && !/^(?:Heard|Signs|On .+|To your phone, on .+):\n- /u.test(r.result)))) conflict = true;
    if (r.ok) {
      if (noResults) empty++;
      else if (r.result.trim()) content++;
    } else if (status === "unavailable") unavailable++;
  }
  const outcome = choices.some(a => a.ok && a.verb !== "wait") ? "acted" : choices.some(a => a.ok) ? "wait"
    : choices.length || !reads.some(a => a.ok) ? "refused" : content ? "observed" : empty ? "empty-read" : "unknown";
  const legacy = reads.some(r => r.ok) && unverified === reads.length;
  const lookup = reads.length ? {
    attempts: reads.length, onlyReads: !choices.length, empty, content, unavailable, unverified,
    sources: reads.map(r => r.read?.from || "(unread)"),
  } : null;
  return { outcome, legacy, conflict, lookup };
}

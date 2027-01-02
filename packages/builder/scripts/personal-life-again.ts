// The second and last pass over one record: what the check found goes back once to whoever wrote it, in plain words.
import { checkLife, unread } from "./personal-life-saved.ts";
import type { LifeProfile } from "./personal-life-types.ts";

/** The letter for the reader, or nothing when the record holds and quotes the whole goal. */
export function againText(row: unknown, p: LifeProfile): string | undefined {
  const { life, faults } = checkLife(row, p), missing = unread(p, life), record = row as Record<string, unknown>;
  if (!faults.length && !missing.length) return;
  const lines = [`A program read your record of ${p.id}.`];
  for (const [i, f] of faults.entries()) {
    const [list, at] = f.entry.split("/"), value = record[list!], written = Array.isArray(value) ? value[Number(at) - 1] : value;
    lines.push("", `${i + 1}. ${f.entry}: ${f.say}.`, `   ${f.part ? "Only this part was left out" : "The whole entry was left out"}. You wrote: ${JSON.stringify(written)}`);
  }
  if (missing.length) lines.push("", "No entry quotes these words of the goal. Look whether they hold an aim, a worry or a thought. If they do not, leave them.", ...missing.map(m => "- " + JSON.stringify(m)));
  lines.push("", "Read the card once more and answer with the whole JSON object again, not with the changes alone.",
    "Correct each entry of this list from the text, or take it out. A part that the text does not say is null. Keep every other entry as it was.",
    "The number in `aim` of a worry counts the entries of your new list of aims, from 1. Do not invent anything to satisfy this list.");
  return lines.join("\n");
}

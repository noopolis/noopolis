// Keep only aggregate counts. No representation here establishes who was addressed
// or whether a physical item was available, offered, received, or wanted.
import { parseArgs } from "node:util";
import { chime } from "./sources.ts";
import { handoffPhrase, presentedWord } from "../../src/measure/handoff-context.ts";
import { requestLanguage } from "../../src/measure/request-language.ts";

// Frozen legacy rule for a paired sensitivity control on the same transcript.
const concrete = /^(?:(?:colored|colour|red|blue|green|black|white|drawing|shopping|paper|plastic|cloth|face|clean|spare|house|car|front door|kitchen|sewing) )?(?:pencils?|pens?|crayons?|markers?|books?|notebooks?|keys?|bags?|totes?|masks?|cups?|mugs?|plates?|glasses|forks?|spoons?|knives|scissors|tape|towels?|phones?|chargers?|bottles?|water|milk|coffee|tea|bread|butter|salt|sugar|rice|flour|eggs?|tickets?)$/iu;
function baseline(text: string) {
  const question = /\b(?:can|could|will|would) you (?:please )?(?:pass|hand|bring|fetch|get|give|grab|reach) (?:me )?(?:(?:the|an?|my|our|your|some) )?([^?!.;,]{1,42}?)(?: (?:down|over|here|for me|to me))?(?:,? please)?\s*\?/iu.exec(text);
  return !!question?.[1] && concrete.test(question[1]);
}

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const counts = () => ({ segments: 0, namedPresentation: 0, namedWithoutPunctuation: 0, here: 0, presentation: 0, request: 0, cueWithoutPunctuation: 0, prefix: 0, prefixWithoutQuestionMark: 0, legacy: 0, revised: 0,
  both: 0, legacyOnly: 0, revisedOnly: 0, changedOnReplacingQuestionMarks: 0,
  question: 0, imperative: 0, "first-person": 0, fragment: 0 });
const reports: { id: string; split: string; counts: ReturnType<typeof counts> }[] = [];
for (const pooled of [false, true]) {
  let index = 0;
  chime(Boolean(values.reserved), pooled, (id, lines) => {
    const split = index++ < (pooled ? 8 : 2) ? "development" : "check";
    const c = counts();
    for (const { text } of lines) {
      c.segments++;
      const cue = handoffPhrase(text);
      if (cue) c[cue]++;
      const stripped = text.replace(/[.,!?;:]/gu, " ");
      if (handoffPhrase(stripped)) c.cueWithoutPunctuation++;
      if (presentedWord(text)) c.namedPresentation++;
      if (presentedWord(stripped)) c.namedWithoutPunctuation++;
      if (/\b(?:can|could|will|would) you (?:please )?(?:pass|hand|bring|fetch|get|give|grab|reach)\b/iu.test(text)) {
        c.prefix++;
        if (!text.includes("?")) c.prefixWithoutQuestionMark++;
      }
      const before = baseline(text), after = requestLanguage(text);
      const noQuestions = requestLanguage(text.replace(/\?/gu, "."));
      if (before) c.legacy++;
      if (after) { c.revised++; c[after.form]++; }
      if (before && after) c.both++;
      if (before && !after) c.legacyOnly++;
      if (!before && after) c.revisedOnly++;
      if (after?.item !== noQuestions?.item || after?.form !== noQuestions?.form) c.changedOnReplacingQuestionMarks++;
    }
    reports.push({ id, split, counts: c });
  });
}
const totals = [...new Set(reports.map(r => r.split))].map(split => {
  const total = counts();
  for (const row of reports.filter(r => r.split === split)) {
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += row.counts[key];
  }
  return { split, ...total };
});
process.stdout.write(JSON.stringify({ source: "CHiME-6", unit: "segment", totals, reports }, null, 2) + "\n");

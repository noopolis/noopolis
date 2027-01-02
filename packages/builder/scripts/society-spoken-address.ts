import type { ParentContact } from "@noopolis/model";

const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
// A listener can leave mid-quote, before the closing punctuation.
export const addressWords = (words: string) =>
  fold(words).replace(/“[^”]*(?:”|$)|"[^"]*(?:"|$)|«[^»]*(?:»|$)|‘[^’]*(?:’|$)/gu, " ");

export function questionForCompanion(words: string): boolean {
  for (const sentence of addressWords(words).matchAll(/([^.!?]*)([.!?]|$)/gu)) {
    if (sentence[2] === "?" && /\b(?:you|your|vos|tu|usted)\b/u.test(sentence[1] ?? "")) return true;
  }
  return false;
}

const family = {
  mother: ["mother", "mom", "mum", "mama", "mommy", "madre"],
  father: ["father", "dad", "papa", "daddy", "padre"],
};

// Ordinary acknowledgments often run straight into a name. Keep the
// lead-in anchored to a new clause, so "I'll say thanks to Ana" and
// "my great idea for Ana" do not pick a recipient.
const salutation = /(?:^|[.!?,\u2014¡¿]\s*)(?:hey|hello|hi|good (?:morning|evening|night)|morning|thank you|thanks|okay|ok|sure(?: thing)?|alright|all right|yes|no|please|great(?: idea)?|got it|gotcha|sounds good|fine|right|of course|perfect|hola|gracias|dale|bueno|si|claro|listo)$/u;
const relative = (word: string) => [...family.mother, ...family.father].includes(word);

/** Check just the greeting in the words available to a particular listener.
 * "Alice and Kim are in the kitchen" alone gives neither person a call. */
export function greetsPair(plain: string, firstName: string): boolean {
  for (const start of plain.split(/[.!?¡¿\u2014]/u)) {
    const pair = /^(?:hi|hey|hello|morning|good (?:morning|evening|night)|hola|buen(?:os)? dias?)[,\s]+@?(\p{L}{2,})\s+(?:and|y)\s+@?(\p{L}{2,})(?=\s*[:,]|$)/u.exec(start.trim());
    if (pair && (pair[1] === firstName || pair[2] === firstName)) return true;
  }
  return false;
}

function jointCall(lead: string, tail: string) {
  // Only pair family titles used together as a greeting. A sentence
  // about the parents, e.g. "Mom and Dad are coming", is not one.
  const last = /^(?:and|y)\s+([\p{L}]+)(?=[.!?,\u2014:]|$)/u.exec(tail);
  if (last?.[1] && relative(last[1]) && (!lead || salutation.test(lead) || /[.!?,\u2014¡¿]$/u.test(lead))) return true;
  const first = /(?:^|\s)([\p{L}]+)\s+(?:and|y)$/u.exec(lead);
  if (!first?.[1] || !relative(first[1]) || (tail && !/^[.!?,\u2014:]/u.test(tail))) return false;
  const intro = lead.slice(0, first.index).trimEnd();
  return !intro || salutation.test(intro) || /[.!?,\u2014¡¿]$/u.test(intro);
}

/** Direct attention is stronger than audibility. Only treat a name or
 * title as a call when it stands apart, follows a greeting, or leads a
 * request. A possessive, a report and an embedded quote are mentions. */
export function callsByName(text: string, name: string, handle: string | undefined, listener: string, parents?: readonly ParentContact[]) {
  const names = new Set<string>();
  const first = fold(name.trim()).split(/\s/u)[0];
  if (first && first.length >= 2) names.add(first);
  const title = parents?.find(p => p.id === listener)?.title;
  if (title && parents?.filter(p => p.title === title).length === 1) for (const term of family[title]) names.add(term);
  const plain = addressWords(text);
  if (first && greetsPair(plain, first)) return true;
  for (const m of plain.matchAll(/@?[\p{L}\p{N}_'-]+(?:’[\p{L}\p{N}]+)?/gu)) {
    const word = m[0];
    const before = plain.slice(0, m.index);
    if (word.startsWith("@") && handle && word === "@" + fold(handle) && !/[\p{L}\p{N}_]$/u.test(before)) return true;
    if (!names.has(word)) continue;
    const lead = before.trimEnd();
    const tail = plain.slice(m.index + word.length).trimStart();
    if (relative(word) && jointCall(lead, tail)) return true;
    const closing = /(?:^|\s)(?:right away|right now|in a minute|see you later|good night)$/u.test(lead);
    if (!salutation.test(lead) && !closing && lead && !/[.!?,\u2014¡¿]$/u.test(lead)) continue;
    if (/^,\s*(?:and|or|y|o)\s+/u.test(tail)) continue;
    if (!tail || /^[,!?\u2014:]/u.test(tail) || /^\.(?!\.)/u.test(tail)
      || /^(?:(?:can|could|would|will|did|do|are|have) you\b|please\b|mira\b|podes\b|puedes\b)/u.test(tail)) return true;
  }
  return false;
}

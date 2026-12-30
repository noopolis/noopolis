import type { ParentContact } from "@noopolis/model";

const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const family = {
  mother: ["mother", "mom", "mum", "mama", "mommy", "madre"],
  father: ["father", "dad", "papa", "daddy", "padre"],
};

/** Direct attention is stronger than audibility. Only treat a name or
 * title as a call when it stands apart, follows a greeting, or leads a
 * request. A possessive, a report and an embedded quote are mentions. */
export function callsByName(text: string, name: string, handle: string | undefined, listener: string, parents?: readonly ParentContact[]) {
  const names = new Set<string>();
  const first = fold(name.trim()).split(/\s/u)[0];
  if (first && first.length >= 2) names.add(first);
  const title = parents?.find(p => p.id === listener)?.title;
  if (title && parents?.filter(p => p.title === title).length === 1) for (const term of family[title]) names.add(term);
  const plain = fold(text).replace(/“[^”]*”|"[^"]*"|«[^»]*»/gu, " ");
  for (const m of plain.matchAll(/@?[\p{L}\p{N}_'-]+(?:’[\p{L}\p{N}]+)?/gu)) {
    const word = m[0];
    const before = plain.slice(0, m.index);
    if (word.startsWith("@") && handle && word === "@" + fold(handle) && !/[\p{L}\p{N}_]$/u.test(before)) return true;
    if (!names.has(word)) continue;
    const lead = before.trimEnd();
    const tail = plain.slice(m.index + word.length).trimStart();
    const greeting = /(?:^|[.!?,—¡¿]\s*)(?:hey|hello|hi|good morning|morning|thank you|thanks|okay|ok|sure|alright|yes|no|please|hola|gracias|dale|bueno|si)$/u.test(lead);
    if (!greeting && lead && !/[.!?,—¡¿]$/u.test(lead)) continue;
    if (/^,\s*(?:and|or|y|o)\s+/u.test(tail)) continue;
    if (!tail || /^[,!?—:]/u.test(tail) || /^\.(?!\.)/u.test(tail)
      || /^(?:(?:can|could|would|will|did|do|are|have) you\b|please\b|mira\b|podes\b|puedes\b)/u.test(tail)) return true;
  }
  return false;
}

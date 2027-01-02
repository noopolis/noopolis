// The seam between the life record (form life-1, owned by the life lane) and personal talk.
// A record holds pointers into the person's own profile. Here a worry or a thought becomes a sentence
// this person can say in the first person, or it is left out. Unsure means left out.
import type { TalkSubject } from "./personal-types.ts";

type Words = readonly [field: string, from: number, to: number];
interface Who { words: Words; id?: string }
/** The parts of a life record that talk reads. */
export interface LifeForTalk {
  worries: readonly { id: string; words: Words; weight: 1 | 2 | 3; who?: Who; hidden?: true }[];
  mind: readonly { id: string; words: Words; who?: Who; hidden?: true }[];
}
/** Who speaks: own names, the pronoun the profile uses for its owner, and the words the profile writes with a capital inside a sentence. */
export interface Speaker { names: readonly string[]; pronoun: "she" | "he"; proper?: ReadonlySet<string> }
const NO_PERSON = /^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|I)$/;
/** Words a profile writes with a capital inside a sentence, and the names of the people this person knows. */
export const properWords = (texts: readonly (string | undefined)[], known: readonly string[] = []): ReadonlySet<string> =>
  new Set([...known, ...texts.flatMap(t => t?.match(/(?<=[a-záéíóúñ0-9,;:'’] )[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+/g) ?? [])].filter(w => !NO_PERSON.test(w)));

const SUBORDINATE = /^(?:by the time|when|if|as|because|although|though|while|since|after|before|once|unless|whenever|until|that|which|who|so|and|but|or)\b/i;
const NO_VERB_S = /^(?:was|is|has|does|always|sometimes|perhaps|as|across|less|his|this|thus|yes|us|its|plus|upstairs|downstairs|afterwards|towards|besides)$/i;
const DANGLING = /\b(?:it|its|them|they|their|that|this|these|those|then|anyway|again|there|one|ones|so)\b/i;
const OPEN_END = /\b(?:and|or|but|said|asked|which|who|to|the|a|an|with|of|for|my|is|was)$/i;
const VERB = /\b(?:\w+ed|is|am|are|was|were|has|have|had|did|does|do|said|says|went|came|got|gave|made|took|told|kept|met|left|sent|heard|let|bought|brought|wrote|bled|won|lost|sold|saw|knew|goes|knows|leaves|swears|can|could|will|would)\b/i;
// A told memory needs a hold for the listener: a name, a date or number, or something of the speaker's own.
const ANCHOR = /\bmy\b|\d/;
const DEFINES = /\bis in\b|\b(?:is|am|are|was) (?:a|an|the|my|her|his|\w+ years|\d+|in (?:third|second|first|fourth|fifth|sixth) grade|\w+ and)\b|\b(?:lives?|is|am) (?:alone |with |on the |in the )/i;
// What may stand before the speaker's own pronoun: a time or a place, nothing that could own the pronoun.
const BEFORE_OWN = /^(?:(?:in|on|at|by|since|until|after|before|during|for|from|every|each|last|two|three|four|five|six|ten|one|years?|days?|weeks?|months?|ago|the|night|morning|evening|day|year|week|month|and|but|[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+|\d[\d:.]*),?\s+)*$/;
// A sentence a person can say starts with its subject, or with a time or a place.
const STARTS = /^(?:I|my|the|a|an|in|on|at|by|since|every|each|last|two|three|four|five|six|ten|one|some|most|all|both|no|our|we)$/i;
// The rules reader marks many plain memories as worries. Only a sentence that itself names trouble is told as a worry.
const TROUBLE = /\b(?:cancell?ed|fever|cough|unpaid|unopened|closed|shut|owing|owes?|stuck|broken|lost|sick|ill|debts?|bills?|afraid|scared|worried|alone|hospital|died|rent|evict\w*|fired|laid off|hurt|pain)\b/i;
const NAME = /\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\b/g;
const BE: Record<string, string> = { is: "am", has: "have", does: "do", "isn't": "am not", "hasn't": "haven't", "doesn't": "don't" };
const OWN = { she: { subject: "she", rest: /\b(?:her|hers|herself)\b/i, other: /\b(?:he|him|his|himself|they|them|their|theirs)\b/i },
  he: { subject: "he", rest: /\b(?:him|his|himself)\b/i, other: /\b(?:she|her|hers|herself|they|them|their|theirs)\b/i } };

/** The pronoun a profile uses for its owner: the one it uses most. */
export const pronounOf = (text: string): Speaker["pronoun"] =>
  (text.match(/\b(?:he|his|him)\b/gi)?.length ?? 0) > (text.match(/\b(?:she|her|hers)\b/gi)?.length ?? 0) ? "he" : "she";

/** One sentence of a profile as its owner would say it, lower case first for use after "that". Undefined when a pronoun
 * could mean somebody else, when a verb form can not be made, or when it is too long to say in one breath. */
export function ownSentence(text: string, self: Speaker): string | undefined {
  let t = text.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  const comma = t.indexOf(", ");
  if (comma > 0 && t.slice(0, comma).split(" ").length >= 5) t = t.slice(0, comma);
  const count = t.split(" ").length;
  if (count < 4 || count > 16 || SUBORDINATE.test(t) || /["“”:()\u2014–;]|\b(?:she|he)['’]s\b/i.test(t)) return;
  // A word that points at an earlier sentence, a cut that leaves the sentence open, or a plain description of somebody: nothing to say.
  if (DANGLING.test(t) || OPEN_END.test(t) || DEFINES.test(t) || !VERB.test(t)) return;
  const own = OWN[self.pronoun], mine = new RegExp("\\b(?:" + self.names.join("|") + ")\\b");
  const others = (part: string) => (part.match(NAME) ?? []).filter((n, i) => !self.names.includes(n) && !NO_PERSON.test(n) && !(i === 0 && part.startsWith(n) && !self.proper?.has(n)));
  // Somebody else's pronoun needs a name before it in the same sentence.
  const other = own.other.exec(t);
  if (other && !others(t.slice(0, other.index)).length) return;
  const first = new RegExp("\\b" + own.subject + "\\b|" + own.rest.source, "i").exec(t);
  // After another person's name, "her" or "his" may mean that person.
  if (first && (others(t.slice(0, first.index)).length || !BEFORE_OWN.test(t.slice(0, first.index)))) return;
  // "She walks" needs "I walk". Only the few forms below are made. Any other verb in -s is left out.
  const subject = new RegExp("\\b(?:" + own.subject + "|" + self.names.join("|") + ")((?: \\w+ly| always| never| still| often| also| just)?) ([\\w']+)", "gi");
  let bad = false;
  t = t.replace(subject, (all, adverb: string, verb: string, at: number) => {
    const owner = all.slice(0, all.length - adverb.length - verb.length - 1);
    if (self.names.includes(owner) && at > 0 && !/\b(?:and|but|so|because|that|when|while)$/i.test(t.slice(0, at).trim())) return all;
    const low = verb.toLowerCase();
    if (BE[low]) return "I" + adverb + " " + BE[low];
    if (/s$/.test(low) && !NO_VERB_S.test(low)) bad = true;
    return "I" + adverb + " " + verb;
  });
  if (bad) return;
  for (const name of self.names) t = t.replace(new RegExp("\\b" + name + "'s\\b", "g"), "my").replace(new RegExp("\\b" + name + "\\b", "g"), "me");
  if (self.pronoun === "she") t = t.replace(/\bherself\b/gi, "myself").replace(/\bhers\b/gi, "mine")
    .replace(/\bher(?=\s+(?:about|at|to|in|on|with|for|from|and|or|when|if|that|a|an|the)\b|\s*$)/gi, "me").replace(/\bher\b/gi, "my").replace(/\bshe\b/gi, "I");
  else t = t.replace(/\bhimself\b/gi, "myself").replace(/\bhim\b/gi, "me").replace(/\bhis\b/gi, "my").replace(/\bhe\b/gi, "I");
  if (mine.test(t) || /\b(?:I|me) (?:I|me)\b/.test(t) || /^I .*\b(?:and|but) (?:\w+ )?(?:has|is|does|hasn't|isn't|doesn't)\b/.test(t)) return;
  t = t.replace(/^I and (my (?:\w+ )?[A-ZÁÉÍÓÚÑ]\S+|my \w+|[A-ZÁÉÍÓÚÑ]\S+) /, "$1 and I ");
  const head = t.split(" ")[0]!;
  if (!STARTS.test(head) && !self.proper?.has(head) && !/^\d/.test(head)) return;
  if (/^I\b.*\bme\b/.test(t) || /^(?:one|two|three|four|five|six|ten) \w+ed\b/i.test(t) || /\b(?:one|two|three|four|five|six|ten)$/i.test(t)) return;
  if (!ANCHOR.test(t) && !t.split(" ").some(w => self.proper?.has(w.replace(/['’]s$|[,.]$/g, "")))) return;
  return head === "I" || self.proper?.has(head) ? t : head.toLowerCase() + t.slice(head.length);
}

/** Worries and thoughts of one life as things this person can say. At most four worries and six thoughts, in the order of the record. */
export function lifeSubjects(life: LifeForTalk, text: (words: Words) => string, self: Speaker, nameOf: (id: string) => string | undefined = () => undefined): TalkSubject[] {
  const out: TalkSubject[] = [], seen = new Set<string>();
  const take = (kind: TalkSubject["kind"], rows: readonly { id: string; words: Words; weight?: 1 | 2 | 3; who?: Who; hidden?: true }[], most: number) => {
    let n = 0;
    for (const row of rows) {
      const words = ownSentence(text(row.words), self);
      if (!words || seen.has(words) || n >= most) continue;
      // The person a row concerns, under the name this profile uses. A hidden row about somebody without a name is never said.
      const about = row.who && [row.who.id && nameOf(row.who.id), ...text(row.who.words).match(NAME) ?? []].find(n => !!n && !!self.proper?.has(n));
      if (row.who && !about && row.hidden) continue;
      seen.add(words);
      n++;
      out.push({ id: row.id, kind: kind === "worry" && TROUBLE.test(words) ? "worry" : "mind", form: "clause", words, ...(about && { about }), ...(row.hidden && { hidden: true }), ...(row.weight && { weight: row.weight }) });
    }
  };
  take("worry", life.worries, 4);
  take("mind", life.mind, 6);
  return out;
}

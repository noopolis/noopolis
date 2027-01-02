// When a line is no reply: it says again what was said in the place today, opens the way a recent line opened, or
// answers a question with another question. Room talk turns such a line down and names it, with the reason, in the
// next try's prompt, so a small model's talk moves on instead of circling one question all day.

/** One line said in a place today. */
export interface PlaceLine { who: string; text: string }
/** A line a speaker came up with that was no reply, and why, in plain words. */
export interface TurnedDown { text: string; why: string }

/** Recent lines a new line may not open like. */
export const SHAPE = 6;

const plain = (line: string): string => line.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

// Words too common to name what a couple talked about.
const COMMON = new Set(("the and you are was for not but can did get got has had how now out see saw say she him her his its our too two why who "
  + "way yes any all one off let may own put set try use day yet ill ive youll youve about after again also back been before being both came "
  + "come could didnt does doing done down even ever every from "
  + "gets going gone good have here just know left like look made make maybe more much must need never next only over really right said same "
  + "should since some still sure take tell than that thats them then there these they thing think this those today told very want well "
  + "went were what when where which while will with would yeah your youre dont cant wont lets morning night tonight yesterday okay fine").split(" "));

const wordsOf = (line: string, skip: ReadonlySet<string> = new Set()): Set<string> =>
  new Set(plain(line).split(" ").filter((word) => word.length > 3 && !COMMON.has(word) && !skip.has(word)));
const rawWordsOf = (line: string, skip: ReadonlySet<string> = new Set()): Set<string> =>
  new Set(plain(line).split(" ").filter((word) => word.length > 3 && !skip.has(word)));
const nameWords = (names: readonly string[]): Set<string> =>
  new Set(names.flatMap((name) => plain(name).split(" ").filter((word) => word.length >= 3)));

/** The words of a line that name what it is about: three letters or more ("app", "pay"), none of the common ones. */
const topicsOf = (line: string): Set<string> => new Set(plain(line).split(" ").filter((word) => word.length >= 3 && !COMMON.has(word)));

/** Whether `line` only says again what `before` said: identical text, Jaccard similarity on long lines, or strict overlap on short lines. */
export function repeats(line: string, before: string, skip: ReadonlySet<string> = new Set()): boolean {
  if (plain(line) === plain(before)) return true;
  const a = wordsOf(line, skip), b = wordsOf(before, skip);
  if (Math.max(a.size, b.size) >= 14) {
    if (Math.min(a.size, b.size) < 4) return false;
    const shared = [...a].filter((word) => b.has(word)).length;
    const union = a.size + b.size - shared;
    return union > 0 && shared / union >= 0.65;
  }
  if (Math.min(a.size, b.size) >= 3) {
    const shared = [...a].filter((word) => b.has(word)).length;
    return shared / Math.min(a.size, b.size) >= 0.75;
  }
  if (Math.max(a.size, b.size) < 4) {
    const ra = rawWordsOf(line, skip), rb = rawWordsOf(before, skip);
    if (Math.min(ra.size, rb.size) < 4) return false;
    const shared = [...ra].filter((word) => rb.has(word)).length;
    return shared / Math.min(ra.size, rb.size) >= 0.75;
  }
  return false;
}

/** The first `count` words, past a leading "Name," or "So,": "Mara, did you see the phone?" opens "did you see". */
export function opening(line: string, count = 3): string {
  const words = plain(line.replace(/^\s*[\p{L}']+\s*,\s*/u, "")).split(" ").filter(Boolean);
  return words.length > count ? words.slice(0, count).join(" ") : "";
}

/** Lines back a word must fill WORN of before a line that leans on two such words goes over old ground. */
const RECENT = 10, WORN = 4;
/** The words the last RECENT lines kept coming back to, excluding resident names. */
const worn = (lines: readonly PlaceLine[], skip: ReadonlySet<string> = new Set(), threshold = WORN): Set<string> => {
  const counts = new Map<string, number>();
  for (const line of lines.slice(-RECENT)) for (const word of topicsOf(line.text)) if (!skip.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return new Set([...counts].filter(([, count]) => count >= threshold).map(([word]) => word));
};

/** The words that name a place's and a person's work (its signs, menu, roles and duties): talk at work comes back to them
 * all day, so they never count as going over old ground. */
export const vocabulary = (text: string): Set<string> => topicsOf(text);

/** Whether every sentence of the line is a question. */
export const asksOnly = (line: string): boolean =>
  line.trim().split(/(?<=[.!?])\s+/).filter((part) => /\p{L}/u.test(part)).every((part) => /\?["”')]*$/.test(part.trim())) && /\?/.test(line);

export interface ReplyCheckOptions {
  /** Resident names whose constituent words never count as worn topics. */
  names?: readonly string[];
  /** Minimum occurrences in the last RECENT lines before a word is worn (defaults to 4). */
  wornAt?: number;
}

/** Why `line`, by `speaker`, is no reply to what was said in the place today (oldest first), or "" when it is one. Words
 * of `work` are never worn. */
export function notAReply(
  line: string,
  speaker: string,
  today: readonly PlaceLine[],
  work: ReadonlySet<string> = new Set(),
  options?: ReplyCheckOptions,
): string {
  const skip = nameWords(options?.names ?? []);
  if (today.some((said) => repeats(line, said.text, skip))) return "it says again what was already said today";
  const open = opening(line);
  if (open && today.slice(-SHAPE).some((said) => opening(said.text) === open)) return "it opens like a recent line (\"" + open + "...\")";
  const start = opening(line, 2), mine = today.filter((said) => said.who === speaker).at(-1);
  if (start && mine && opening(mine.text, 2) === start) return "it opens like your last line (\"" + start + "...\")";
  const old = [...topicsOf(line)].filter((word) => worn(today, skip, options?.wornAt ?? WORN).has(word) && !work.has(word));
  if (old.length >= 2) return "it goes over " + old.slice(0, 2).join(" and ") + " again";
  const last = today.at(-1);
  if (last && last.who !== speaker && asksOnly(last.text) && asksOnly(line)) return "it answers a question with another question";
  return "";
}

/** The prompt rule that keeps a speaker off the lines it was just turned down for. */
export const avoidRule = (lines: readonly TurnedDown[]): string =>
  lines.length ? " You already came up with these, and none was a reply: " + lines.map((line) => "\"" + line.text + "\" (" + line.why + ")").join(", ") + ". Say something new instead." : "";

/** What the talk in a place already went over today: the words most lines shared, most used first, at most `most`. */
export function talkedAbout(lines: readonly PlaceLine[], names: readonly string[], most = 6): string[] {
  const skip = nameWords(names);
  const counts = new Map<string, number>();
  for (const line of lines) for (const word of topicsOf(line.text)) if (!skip.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1]).slice(0, most).map(([word]) => word);
}

/** Lines back a named subject may come up in at most once before it is spent, while nothing new happens to it. */
export const SPENT = 6;
const keysOf = (subject: string): string[] =>
  [...new Set(subject.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => /\p{N}/u.test(word) || (word.length >= 3 && !COMMON.has(word))))];

/** Whether `line` brings up `subject`: a word of it with a number in it ("v7"), or two of its words ("olive oil"), or its one word. */
export function mentions(line: string, subject: string): boolean {
  const keys = keysOf(subject), words = new Set(line.toLowerCase().split(/[^\p{L}\p{N}]+/u));
  const shared = keys.filter((key) => words.has(key));
  return shared.some((key) => /\p{N}/u.test(key)) || (shared.length > 0 && shared.length >= Math.min(keys.length, 2));
}

/** The subjects the last SPENT lines in a place came back to twice or more, unless what just happened there (`fresh`)
 * names them again: a named drink the staff keep praising is spent, a drink just ordered is not. */
export const spentSubjects = (lines: readonly PlaceLine[], subjects: readonly string[], fresh: readonly string[] = []): string[] =>
  subjects.filter((subject) => !fresh.some((news) => mentions(news, subject))
    && lines.slice(-SPENT).filter((line) => mentions(line.text, subject)).length >= 2);

import { spokenWords } from "./conversation-timing.ts";

/** Diagnostic for testing a reviewer. It never assigns a score to a recording.
 * Each alternative is the same person's own utterance under matched conditions. */
export type ContextLine = { speaker: string; room: string; start: number; text: string };
type Exchange<T> = { before: T; after: T };
export interface ReplyPair<T> { first: Exchange<T>; second: Exchange<T> }

export function replyPairs<T extends ContextLine>(lines: readonly T[], accepts: (a: T, b: T) => boolean) {
  const previous = new Map<string, T>();
  const pending = new Map<string, Exchange<T>[]>();
  const pairs: ReplyPair<T>[] = [], used = new Set<T>();
  let eligible = 0;
  for (const after of lines) {
    const { speaker, room, start, text } = after;
    const before = previous.get(room);
    if (!speaker || !room || !Number.isFinite(start) || (before && before.start > start)) throw Error("Invalid context or turn order");
    previous.set(room, after);
    if (!before || before.speaker === speaker || start - before.start > 30 || !accepts(before, after)) continue;
    const words = spokenWords(text);
    if (!words || !spokenWords(before.text)) continue;
    eligible++;
    if (used.has(before) || used.has(after)) continue;
    const key = JSON.stringify([room, before.speaker, speaker, words, /[?¿？]/u.test(text)]);
    const group = pending.get(key) ?? [];
    const first = group.find(g => !used.has(g.before) && !used.has(g.after) && start - g.after.start >= 30 &&
      g.after.text.toLowerCase().trim() !== text.toLowerCase().trim());
    if (first) {
      pairs.push({ first, second: { before, after } });
      for (const line of [before, after, first.before, first.after]) used.add(line);
    } else {
      group.push({ before, after });
      pending.set(key, group);
    }
  }
  return { eligible, pairs };
}

/** The speaker's recent, clearly audible local context. Stop at other alternatives in this test
 * so a previous question cannot inadvertently disclose the key to another. */
export function replyHistory<T extends ContextLine>(lines: readonly T[], pair: Exchange<T>, otherChoices: ReadonlySet<T>,
  heard: (line: T, speaker: string) => boolean) {
  const prior: T[] = [];
  const { before, after } = pair;
  for (let i = lines.indexOf(before) - 1; i >= 0 && prior.length < 5; i--) {
    const line = lines[i];
    if (!line || line.room !== before.room) continue;
    if (line.start < before.start - 120 || otherChoices.has(line)) break;
    if (line.speaker === after.speaker || heard(line, after.speaker)) prior.unshift(line);
  }
  return prior;
}

const words = (s: string) => s.toLowerCase().replaceAll("’", "'").match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];

/** A deliberately weak reference strategy. Can word reuse alone identify the original?
 * Include a same-length parroting control to expose spurious improvements. */
export function wordReuse(context: string, original: string, alternative: string) {
  const phrase = words(context);
  const tokens = new Set(phrase.filter(w => w.length >= 3));
  const overlap = (reply: readonly string[]) => [...new Set(reply)].filter(w => tokens.has(w)).length;
  const actual = words(original);
  const echo = actual.map((_, i) => phrase[i % phrase.length] ?? "");
  return { original: overlap(actual), alternative: overlap(words(alternative)), echo: overlap(echo) };
}

/** Only numbers leave here, including ties and the recording's denominators.
 * Two directions of a swap are related observations. */
export function replyControl<T extends ContextLine>({ eligible, pairs }: ReturnType<typeof replyPairs<T>>) {
  const scores = pairs.flatMap(({ first, second }) => [
    wordReuse(first.before.text, first.after.text, second.after.text),
    wordReuse(second.before.text, second.after.text, first.after.text),
  ]);
  const better = { original: 0, alternative: 0, tied: 0 };
  const echo = { original: 0, echo: 0, tied: 0 };
  for (const row of scores) {
    better[row.original === row.alternative ? "tied" : row.original > row.alternative ? "original" : "alternative"]++;
    echo[row.original === row.echo ? "tied" : row.original > row.echo ? "original" : "echo"]++;
  }
  return { eligible, pairs: pairs.length, compared: scores.length, better, versusEcho: echo };
}

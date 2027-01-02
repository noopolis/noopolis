import { checkpoint } from "./personal-checkpoint.ts";

// What one person remembers of the own words of this day: each line, to whom it went, how often a kind of line went to one
// listener, and who said no to what. It reads no other mind. It keeps a person from saying the same thing twice to the same ears.

/** The waking day. What was said before it is forgotten. */
export const DAY = 64800;
const HOUR = 3600;

export function dayMemory() {
  const at = new Map<string, number>(), to = new Map<string, number>(), kinds = new Map<string, { n: number; since: number }>(), no = new Map<string, number>();
  const within = (t: number | undefined, now: number, span: number) => t !== undefined && now - t < span;
  return {
    /** Everything held here, for somebody who takes a line back. */
    clock: checkpoint({at,to,kinds,no}, () => ({}), () => {}),
    books: [at, to, kinds, no] as Map<string, unknown>[],
    said(line: string, listener: string, kind: string, now: number) {
      at.set(line, now);
      to.set(listener + "|" + line, now);
      const key = listener + "|" + kind, count = kinds.get(key);
      kinds.set(key, count && now - count.since < DAY ? { ...count, n: count.n + 1 } : { n: 1, since: now });
    },
    /** How often a line of this kind went to this listener today. */
    times(listener: string, kind: string, now: number) {
      const count = kinds.get(listener + "|" + kind);
      return count && now - count.since < DAY ? count.n : 0;
    },
    /** The wordings that are not worn out: those never said today, or else those that this listener has not heard today and nobody heard in the last hour. */
    unworn(lines: readonly string[], listener: string, now: number): string[] {
      const fresh = lines.filter(l => !within(at.get(l), now, DAY));
      return fresh.length ? fresh : lines.filter(l => !within(to.get(listener + "|" + l), now, DAY) && !within(at.get(l), now, HOUR));
    },
    refused(by: string, subject: string, now: number) { no.set(by + "|" + subject, now); },
    saidNo: (who: string, subject: string, now: number) => within(no.get(who + "|" + subject), now, DAY),
  };
}

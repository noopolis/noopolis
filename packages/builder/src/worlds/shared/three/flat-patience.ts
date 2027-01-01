// How long a room waits for one of its people, programs or first drawings, and how many of one kind may be on their way.
import type { WebGLRenderer } from "three";
import { nowMs } from "../../core/index.ts";

/** All that one try waits for from outside, together: the file, its pictures, the program. */
export const PATIENCE_MS = 15_000;
/** Nothing that hangs can be called off. With two past their time no other begins, and never more than six at once: for each
 *  card and file. One that is on its way in good time keeps nobody else out: not a namesake, not the next visit. */
const MOST_LATE = 2, MOST_AT_ONCE = 6;
const running = new WeakMap<WebGLRenderer, Map<string, Set<{ readonly since: number }>>>();
export function begin<T>(renderer: WebGLRenderer, what: string, start: () => Promise<T>, over: (work: Promise<T>) => Promise<unknown> = (work) => work): Promise<T> {
  let known = running.get(renderer);
  if (!known) running.set(renderer, known = new Map<string, Set<{ readonly since: number }>>());
  const all = known, others = all.get(what) ?? new Set(), now = nowMs();
  if (others.size >= MOST_AT_ONCE || [...others].filter(({ since }) => now - since >= PATIENCE_MS).length >= MOST_LATE) throw new Error("still at " + what);
  const work = start(), one = { since: now }, end = (): void => { others.delete(one); if (!others.size) all.delete(what); };
  all.set(what, others.add(one));
  void over(work).then(end, end);
  return work;
}

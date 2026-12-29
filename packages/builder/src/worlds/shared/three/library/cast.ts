// Who plays whom: the person an id is, the same all day. Only when somebody comes near enough to be told apart, and the
// same person stands beside them already, do they take the next best one, and keep it.
import { unitOf } from "../look-kit.ts";
import { choose, type Choice } from "./choice.ts";
import type { Figure } from "./frame.ts";
import type { LibraryPerson } from "./pack.ts";

/** So near nobody comes into view beside their double, metres, and how many others they try. */
export const APART = 6, TRIES = 5;
const MOST = 40_000;

export class Cast {
  private readonly first = new Map<string, Choice>(); private readonly other = new Map<string, Choice>();
  private seen: ReadonlySet<string> = new Set();
  private readonly persons: readonly LibraryPerson[];
  constructor(persons: readonly LibraryPerson[]) { this.persons = persons; }

  who(id: string): Choice {
    let c = this.other.get(id) ?? this.first.get(id);
    if (!c) {
      if (this.first.size > MOST) this.first.clear();
      this.first.set(id, c = choose(id, this.persons));
    }
    return c;
  }

  /** Looks at those large enough to be told apart. Who already was so stays who they are. */
  settle(large: readonly Pick<Figure, "id" | "x" | "z" | "unit">[]): void {
    const { seen } = this, come = large.filter((f) => !seen.has(f.id)).sort((a, b) => unitOf(a.id, 89) - unitOf(b.id, 89) || (a.id < b.id ? -1 : 1));
    this.seen = new Set(large.map((f) => f.id));
    if (!come.length) return;
    const placed = new Map<string, Pick<Figure, "x" | "z">[]>();
    const place = (f: Pick<Figure, "id" | "x" | "z">): void => { const { id } = this.who(f.id).person, list = placed.get(id); if (list) list.push(f); else placed.set(id, [f]); };
    for (const f of large) if (seen.has(f.id)) place(f);
    for (const f of come) {
      /** Metres to the nearest double. */
      const room = (c: Choice): number => Math.min(Infinity, ...(placed.get(c.person.id) ?? []).map((o) => Math.hypot(o.x - f.x, o.z - f.z) / f.unit));
      let best = this.who(f.id), far = room(best);
      const tried = new Set([best.person]);
      for (let i = 0; i < TRIES && far < APART; i++) {
        const next = choose(f.id, this.persons, tried);
        if (!next) break;
        tried.add(next.person);
        const now = room(next);
        if (now > far) { best = next; far = now; }
      }
      if (best !== this.who(f.id)) this.other.set(f.id, best);
      place(f);
    }
  }
}

import { beforeAll, describe, expect, test } from "vitest";
import { loadPeopleFile } from "#library-people";
import { CHILD, fileOf, nearChild, withChildren } from "./child.ts";
import type { BodyTraffic } from "../body-parts.ts";
import { choose } from "./choice.ts";
import { readNear, readPeople, type LibraryPerson, type PeopleData } from "./pack.ts";
import { splitFigures } from "./split.ts";

let grown: PeopleData, data: PeopleData, children: LibraryPerson[];
beforeAll(async () => { grown = await readPeople((await loadPeopleFile("people"))!); data = withChildren(grown); children = data.persons.filter((p) => p.kind === "c"); });

/** The places of a body at rest as it stands in the city, metres. */
function places(p: LibraryPerson, level: 0 | 1 | 2 | 3): number[][] {
  const [first, count] = p.levels[level], [low, reach] = data.span, size = p.kind === "c" ? CHILD : 1, m = (v: number): number => (v / 65535 * reach + low) * size;
  return Array.from({ length: count }, (_, i) => { const a = data.shape[(first + i) * 8]!, b = data.shape[(first + i) * 8 + 1]!; return [m(a & 65535), m(a >>> 16), m(b & 65535)]; });
}
const top = (all: number[][]): number => Math.max(...all.map((p) => p[1]!));

describe("children of the library", () => {
  test("stand as tall as a child of six to ten in every size, on the same ground", () => {
    expect(children.length).toBeGreaterThan(5);
    for (const p of children) for (const level of [0, 1, 2, 3] as const) {
      const all = places(p, level);
      expect(top(all), p.id + level).toBeGreaterThan(1.13);
      expect(top(all), p.id + level).toBeLessThan(1.45);
      expect(Math.min(...all.map((q) => q[1]!)), p.id + level).toBeGreaterThan(-.02);
    }
  });

  test("have a larger head for their height than who they are made of, and the same clothes and motions", () => {
    for (const p of children) {
      const own = grown.persons.find((g) => g.id === fileOf(p.id))!, wide = (q: LibraryPerson): number => {
        const all = places(q, 0), high = top(all);
        return 2 * Math.max(...all.filter((v) => v[1]! > high * .93).map((v) => Math.abs(v[0]!))) / high;
      };
      expect(wide(p) / wide(own), p.id).toBeGreaterThan(1.15);
      expect(p.clips).toBe(own.clips);
      const [a, n] = p.levels[0], [b] = own.levels[0];
      for (let i = 0; i < n; i++) expect(data.shape[(a + i) * 8 + 2]).toBe(data.shape[(b + i) * 8 + 2]);
    }
  });

  test("a near child is the one of the far", async () => {
    for (const p of children) {
      const body = nearChild(p.id, await readNear((await loadPeopleFile(fileOf(p.id)))!), data.joints), [low, reach] = body.span;
      let high = 0;
      for (let i = 1; i < body.index.length; i++) if (body.index[i]! < body.places.length / 4) high = Math.max(high, body.places[body.index[i]! * 4 + 1]!);
      expect(Math.abs((high / 65535 * reach + low) * CHILD - top(places(p, 0))), p.id).toBeLessThan(.03);
    }
  });

  test("only a child is one of them, and a child is nobody else", () => {
    const ids = Array.from({ length: 400 }, (_, i) => "crowd." + i);
    expect(new Set(ids.map((id) => choose(id, data.persons, undefined, undefined, true).person.id)).size).toBe(children.length);
    for (const id of ids) {
      expect(choose(id, data.persons, undefined, undefined, true).person.kind).toBe("c");
      expect(choose(id, data.persons)).toEqual(choose(id, grown.persons));
    }
  });

  test("walk beside the grown at their own size, and keep their figure on a seat", () => {
    const kid = (posture: string): BodyTraffic => ({ at: [3, .3, 4], turn: [0, 1], scale: 1, body: { id: "crowd.7", posture, look: { look: "person", child: true, scale: .8 } } }) as never;
    const idle = kid("standing"), walking = { ...idle, body: { ...idle.body!, idle: false } };
    const others = [idle, kid("seated"), { ...idle, body: { ...idle.body!, idle: true } }, { ...walking, indoors: true }, kid("riding")];
    const { rest, figures } = splitFigures([walking, ...others], .42);
    expect(rest).toEqual(others);
    expect(figures).toHaveLength(1);
    expect(figures[0]).toMatchObject({ child: true, act: "walk", unit: .42 });
  });
});

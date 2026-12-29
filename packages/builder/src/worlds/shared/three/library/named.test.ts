import { beforeAll, describe, expect, it } from "vitest";
import type { LiveLooks, ProfileLook } from "../../../core/index.ts";
import type { BodyTraffic, RobotBody } from "../body-parts.ts";
import { choose, Choices } from "./choice.ts";
import { figureCrown } from "./crown.ts";
import type { Figure } from "./frame.ts";
import { loadPeopleFile } from "./files-node.ts";
import { readPeople, type PeopleData } from "./pack.ts";
import { roomFigures, splitFigures, unitOfBodies } from "./split.ts";

let data: PeopleData;
beforeAll(async () => { data = await readPeople((await loadPeopleFile("people"))!); });
const names = Array.from({ length: 200 }, (_, i) => `agent-${i}`);
const woman: ProfileLook = { key: "w", presents: "woman", years: 34, picks: {} };
const looks = (character?: string): LiveLooks => Object.assign(() => "person", {
  character: (id: string) => id === character ? "own" : undefined, child: (id: string) => id === "kid", profile: (id: string) => id === "mira" ? woman : undefined }) as unknown as LiveLooks;
const body = (id: string, more: object = {}): RobotBody => ({ id, posture: "standing", look: { look: "person" }, idle: true, ...more }) as RobotBody;
const item = (b: RobotBody, more: object = {}): BodyTraffic => ({ at: [3, .3, 4], turn: [0, 1], scale: 1, body: b, ...more }) as unknown as BodyTraffic;
const figure = (more: Partial<Figure> = {}): Figure => ({ id: "mira", x: 2, y: .3, z: 5, ahead: 1, across: 0, unit: .42, act: "stand", stride: 0, room: 0, ...more });

describe("a named agent", () => {
  it("wears the library for what it has a motion for, and keeps their own figure for the rest", () => {
    const of = (more: object, place?: object, own?: string): string | undefined => splitFigures([item(body("mira", more), place)], .42, looks(own)).figures[0]?.act;
    expect(of({})).toBe("stand");
    expect(of({ idle: false })).toBe("walk");
    expect(of({ activity: "talking" })).toBe("talk");
    expect(of({ posture: "seated" })).toBe("sit");
    for (const activity of ["smoking", "serving", "scanning"]) expect(of({ activity }), activity).toBeUndefined();
    expect(of({ posture: "cycling" })).toBeUndefined();
    expect(of({ rest: { kind: "stand", act: "applaud" } })).toBeUndefined();
    expect(of({}, {}, "mira")).toBeUndefined();
  });
  it("stays the same person through a door, as small as the room makes them", () => {
    const of = (more: object, place?: object): Figure => splitFigures([item(body("mira", more), { indoors: true, roomLight: 4, scale: .7, ...place })], .42, looks()).figures[0]!;
    expect(of({ idle: false })).toMatchObject({ act: "walk", room: 1, unit: unitOfBodies(.7), profile: woman });
    expect(of({ posture: "working" }).act).toBe("stand");
    expect(of({ rest: { kind: "stand", act: "call" } }).act).toBe("phone");
    expect(of({ posture: "seated", rest: { kind: "desk" } }).act).toBe("sit");
  });
  it("sits and works in an open floor in place of the furnished figure, which is drawn no more", () => {
    const seat = (id: string, more: object = {}): object => ({ id, at: [1, .2, 3], heading: 0, scale: .7, posture: "seated", hardware: {}, ink: [], ...more });
    const bodies = [seat("mira"), seat("tom", { posture: "working" }), seat("kid"), seat("asleep", { posture: "sleeping" }), seat("own"), seat("upstairs"), seat("away")];
    const mesh = { robotBodies: bodies, figures: new Map(bodies.map((b, i) => [(b as { id: string }).id, [[i === 5 ? 90 : i, i === 5 ? 91 : i + 1]]])) };
    const open = (alpha: number) => roomFigures({ hidden: new Set(["away"]), layers: [{ mesh, alpha, first: 0, end: 50 }] } as unknown as Parameters<typeof roomFigures>[0], looks("own"));
    const { overlay, figures } = open(1);
    expect(figures.map(({ id, act, room, profile }) => [id, act, room, profile])).toEqual([["mira", "sit", 1, woman], ["tom", "stand", 1, undefined]]);
    expect([...overlay!.layers[0]!.hidden!]).toEqual(["away", "mira", "tom"]);
    expect(open(.3).figures).toEqual([]);
    const none = { layers: [{ mesh: { robotBodies: [] }, alpha: 1 }] } as unknown as Parameters<typeof roomFigures>[0];
    expect(roomFigures(none, looks()).overlay).toBe(none);
  });
  it("leaves only their mark on the map once they have melted into it", () => {
    const { rest, figures } = splitFigures([item(body("mira"), { alpha: .3 })], .42, looks());
    expect([rest.length, figures.length]).toEqual([0, 0]);
  });
  it("is one person by their id, with the sex and clothes of their profile", () => {
    const { figures: [f] } = splitFigures([item(body("mira"))], .42, looks());
    expect(f!.profile).toBe(woman);
    expect(new Choices().of(f!, data.persons)).toEqual(new Choices().of(f!, data.persons));
    for (const id of names) {
      const { person } = choose(id, data.persons, woman);
      expect(person.sex).toBe("f");
      expect(person.kind).not.toContain("w");
    }
    expect(new Set(names.map((id) => choose(id, data.persons).person.id)).size).toBeGreaterThan(20);
  });
  it("has their name over the head: standing, sitting, turned, and higher up the screen from above", () => {
    const level = { down: [0, -1, 0] as const };
    for (const id of names.slice(0, 60)) {
      const tall = (more?: Partial<Figure>): number => (figureCrown(figure({ id, ...more }), data, 3, level)[1]! - .3) / .42;
      expect(tall(), id).toBeGreaterThan(1.45); expect(tall(), id).toBeLessThan(2.05);
      expect(tall({ act: "sit" }), id).toBeGreaterThan(1.05); expect(tall({ act: "sit" }), id).toBeLessThan(tall() - .15);
      const [x, , z] = figureCrown(figure({ id, ahead: 0, across: 1 }), data, 3, level);
      expect(Math.hypot(x! - 2, z! - 5) / .42, id).toBeLessThan(.4);
    }
    const [, , z] = figureCrown(figure(), data, 3, { down: [0, 0, 1] as const }), [, , flat] = figureCrown(figure(), data, 3, level);
    expect((flat! - z!) / .42).toBeCloseTo(.12, 2);
  });
});

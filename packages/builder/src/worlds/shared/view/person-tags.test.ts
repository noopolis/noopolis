import { describe, expect, it } from "vitest";
import { atSeat, personTagAnchor, pickTagRise, tagOrder, TAG_RISES } from "./person-tags.ts";

const floor = { id: "home", index: 0 };
const seat: [number, number, number] = [0, 0, 0];

describe("person name tags", () => {
  it("ride on a resident's body when it leaves its seat for the kitchen table", () => {
    const tag = personTagAnchor({ posture: "seated", inside: { id: "home", floor: 0 }, at: [4, 0, 2], scale: 0.8 }, floor, seat);
    expect(tag).toEqual({ at: [4, 1, 2], onBody: true });
  });

  it("hide while the body is on another floor or elsewhere, and mark the seat with no live body", () => {
    expect(personTagAnchor({ inside: { id: "home", floor: 1 }, at: [1, 3, 1] }, floor, seat)).toBeNull();
    expect(personTagAnchor({ inside: { id: "bakery", floor: 0 }, at: [9, 0, 9] }, floor, seat)).toBeNull();
    expect(personTagAnchor(undefined, floor, seat)).toEqual({ at: seat, onBody: false });
    expect(personTagAnchor({ offstage: true }, floor, seat)).toEqual({ at: seat, onBody: false });
  });

  it("say what someone does only while they sit at their own seat", () => {
    const desk: [number, number, number] = [2, 1.2, 3];
    const at = (x: number, z: number) => personTagAnchor({ posture: "seated", inside: { id: "home", floor: 0 }, at: [x, 0, z] }, floor, desk);
    expect(atSeat(at(2.1, 3.1), desk)).toBe(true);
    expect(atSeat(at(6, 3), desk), "at the conference table, not at the desk").toBe(false);
    expect(atSeat(personTagAnchor(undefined, floor, desk), desk), "no live body: the tag marks the seat").toBe(true);
    expect(atSeat(null, desk)).toBe(false);
  });

  it("claim their spots in the same order whatever the camera sees", () => {
    const tags = [{ id: "sem", priority: 3 }, { id: "gijs", priority: 3 }, { id: "lieke", priority: 5 }];
    const order = (list: typeof tags): string[] => [...list].sort(tagOrder).map((t) => t.id);
    expect(order(tags)).toEqual(["lieke", "gijs", "sem"]);
    expect(order([...tags].reverse())).toEqual(["lieke", "gijs", "sem"]);
  });

  it("stand on the head as drawn this frame, wherever the body is", () => {
    const crown: [number, number, number] = [4.05, 1.31, 2.1];
    const body = { posture: "seated", inside: { id: "home", floor: 0 }, at: [4, 0, 2] as [number, number, number], scale: 0.8 };
    expect(personTagAnchor(body, floor, seat, crown)).toEqual({ at: crown, onBody: true });
    expect(personTagAnchor(undefined, floor, seat, crown), "a figure at its seat").toEqual({ at: crown, onBody: false });
    expect(personTagAnchor({ ...body, inside: { id: "home", floor: 1 } }, floor, seat, crown), "drawn on another floor").toBeNull();
  });

  it("only ever rise straight up when their spot is taken, and drop back onto the head once it is free", () => {
    expect(TAG_RISES.every((rise) => rise >= 0)).toBe(true);
    expect(pickTagRise(() => true)).toBe(0);
    expect(pickTagRise((rise) => rise > 2)).toBe(2);
    expect(pickTagRise(() => false)).toBe(-1);
  });
});

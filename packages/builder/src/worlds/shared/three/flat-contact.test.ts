import { expect, it } from "vitest";
import { tailored } from "./flat-body.ts";
import { crowdFragment, crowdVertex } from "./library/shader.ts";
import { Vector3 } from "three";
import { BodyContacts } from "./flat-contact.ts";
import { jointsOf, sitters } from "./flat-sit-test-support.ts";

it("shades the moving clothes from the other limbs and leaves the fingers clear of their own palm", () => {
  const m = { vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true) };
  tailored(m);
  expect(m.vertexShader).toContain("contactAt(P,N,j.x)");
  expect(m.vertexShader).toContain("if(i==owner");
  expect(m.fragmentShader).toContain("c*=lightAtCloth*lightAtCloth");
});

it("keeps every shadow on its posed joint while sitting down and reaching", () => {
  const contacts = new BodyContacts(), axis = new Vector3(0, 1, 0), turn = .73;
  const toRoom = (p: Vector3) => p.applyAxisAngle(axis, turn).add(new Vector3(3, 0, -6));
  for (const phase of [0, .25, .6, 1]) for (const who of sitters(phase, { settled: phase, joke: true, done: phase })) {
    const at = toRoom(new Vector3(who.left, .047934426229509, 0));
    contacts.update(who.data, at.toArray(), [Math.sin(turn), Math.cos(turn)], who.scale, 0, who.tall, true);
    const point = (index: number) => new Vector3().fromArray(contacts.segments, index * 8);
    const end = (index: number) => point(index).add(new Vector3().fromArray(contacts.segments, index * 8 + 4));
    expect(contacts.segments.every(Number.isFinite)).toBe(true);
    for (const side of [1, -1] as const) {
      const arm = side === 1 ? 6 : 9, leg = side === 1 ? 2 : 4;
      const { shoulder, elbow, wrist, hip, knee, heel } = jointsOf(who, side);
      expect(point(arm).distanceTo(toRoom(shoulder))).toBeLessThan(.0001);
      expect(point(arm + 1).distanceTo(toRoom(elbow))).toBeLessThan(.0001);
      expect(point(arm + 2).distanceTo(toRoom(wrist))).toBeLessThan(.0004);
      expect(end(arm + 2).distanceTo(point(arm + 2))).toBeGreaterThan(.03);
      expect(point(leg).distanceTo(toRoom(hip))).toBeLessThan(.0001);
      expect(point(leg + 1).distanceTo(toRoom(knee))).toBeLessThan(.0001);
      expect(end(leg + 1).distanceTo(toRoom(heel))).toBeLessThan(.0001);
    }
  }
});

it("uses the same legs on the furniture as on the body and drops them on fallback", () => {
  const contacts = new BodyContacts(), occupied = { value: 0 }, onSeat = { value: new Float32Array(96) };
  for (const who of sitters()) {
    contacts.update(who.data, [who.left, .048, 0], [0, 1], who.scale, 0, who.tall, true);
    const offset = occupied.value * 48;
    contacts.seat({ occupied, onSeat });
    expect(onSeat.value.slice(offset, offset + 48)).toEqual(contacts.segments.slice(0, 48));
    expect(contacts.feet.every((v) => v.w === 1)).toBe(true);
  }
  expect(occupied.value).toBe(2);
  occupied.value = 0;
  const [who] = sitters();
  contacts.update(who.data, [0, 1, 0], [0, 1], who.scale, 0, false, false);
  contacts.seat({ occupied, onSeat });
  expect(occupied.value).toBe(0);
  expect(contacts.feet.every((v) => v.lengthSq() === 0)).toBe(true);
});

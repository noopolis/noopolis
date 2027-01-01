import assert from "node:assert/strict";
import { test } from "vitest";
import { alignment, nightAt, settleSleepers, type Night, type SleeperMotion } from "./sleep-poses.ts";
import { bedMotion, type OpenFlat, type PlacedBed } from "../layout/index.ts";

test("sleep is seekable through midnight, changes twice an hour and favours the side", () => {
  const counts = { side: 0, back: 0, stomach: 0 }, poses = new Set<string>();
  for (let person = 0; person < 200; person++) {
    const id = String(person);
    const at = (m: number) => nightAt("winter", id, m, 1);
    const seek = at(1620);
    for (let h = 22; h <= 30; h++) {
      const left = at(h * 60), middle = at(h * 60 + 30), right = at(h * 60 + 60);
      assert.notDeepEqual(left.to, middle.to);
      assert.notDeepEqual(middle.to, right.to);
      for (const { to: { pose } } of [left, middle]) {
        poses.add(pose);
        counts[pose === "stomach" ? pose : pose === "back" || pose === "raised" ? "back" : "side"]++;
      }
    }
    assert.deepEqual(at(1620), seek);
    assert.deepEqual(at(1439).to, at(1440).to);
  }
  assert.equal(poses.size, 6);
  assert.ok(Math.abs(counts.side / 3600 - .547) < .03);
  assert.ok(Math.abs(counts.back / 3600 - .379) < .03);
  assert.ok(Math.abs(counts.stomach / 3600 - .074) < .018);
});

test("partners agree without sharing playback state and separate during the night", () => {
  const contacts = new Set<string>();
  for (let m = -180; m < 420; m += 30) {
    const a = nightAt("winter", "a", m, 1, "b"), b = nightAt("winter", "b", m, -1, "a");
    assert.equal(a.to.contact, b.to.contact);
    if (m === -180) assert.notEqual(a.to.contact, "apart");
    if (a.to.contact === "spoon") assert.equal(a.to.direction, b.to.direction);
    contacts.add(a.to.contact);
  }
  assert.equal(contacts.size, 5);
});

test("a turn travels from the head through shoulder and hip to knee", () => {
  const n: Night = { ...nightAt("winter", "a", 0, 1), side: 1, lane: .5, size: 1, other: 1, strength: 1 };
  const { head, shoulder, hip, knee } = alignment({ ...n, phase: .4 });
  assert.ok(head > shoulder && shoulder > hip && hip > knee && knee > 0);
});

test("a single occupant and unpaired room mates have no paired holds", () => {
  const berths: PlacedBed[] = [-1, 1].map(side => ({ id: String(side), scale: 1, at: [0, 0, 0], heading: 0,
    cover: { edge: side, height: .3, width: 1.8, length: 1.81, id: "bed", offset: .37 * side } }));
  const flat: OpenFlat = { near: true, fixtures: [], night: { seed: "winter", minute: -180, partners: new Map() },
    beds: [{ plan: { berths, keeper: berths[0]!, habit: "make", start: 420, replace: 530 }, stage: "sleep", straight: 0, gather: 0, basket: 0, progress: 0 }] };
  for (const beds of [berths.slice(0, 1), berths]) {
    const motion = new Map<string, SleeperMotion>(beds.map(b => [b.id, bedMotion(b.cover, b.id, -180)]));
    settleSleepers(flat, motion, .71);
    for (const person of motion.values()) assert.equal(person.night?.to.contact, "apart");
  }
});

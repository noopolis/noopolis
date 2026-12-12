import assert from "node:assert/strict";
import { test } from "vitest";
import { demo } from "@noopolis/model";
import { robotHardware } from "./robot-hardware.ts";

test("the example cast has distinguishable faces with all three mechanical head shapes", () => {
  const cast = demo().people.map((p) => robotHardware(p.id));
  assert.equal(new Set(cast.map((h) => h.head)).size, 3);
  assert.equal(new Set(cast.map((h) => JSON.stringify(h))).size, cast.length);
  assert.deepEqual(robotHardware("maya"), {
    head: 1,
    finish: 6,
    aerial: 1,
    chassis: "scout",
    display: "optics",
    ears: 2,
    eye: 0,
    mouth: 0,
    tilt: (3 * Math.PI) / 180,
    stance: -1,
  });
});

test("the robot portrait uses the same identity after profile edits and across group memberships", async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("file:///index.html?faces=robots") });
  t.onTestFinished(() => {
    if (previous) Object.defineProperty(globalThis, "location", previous);
    else Reflect.deleteProperty(globalThis, "location");
  });
  const { portraitOfPerson } = await import("../view/index.ts");
  const ada = demo().people.find((p) => p.id === "ada");
  assert.ok(ada);
  assert.deepEqual(portraitOfPerson(ada), { kind: "robot", id: "ada" });
  const edited = { ...ada, name: "Delta", portrait: 6, role: "Coordinator" };
  assert.deepEqual(portraitOfPerson(edited), portraitOfPerson(ada));
  for (const id of ada.teamIds) {
    const member: typeof ada = { ...ada, teamIds: [id] };
    assert.deepEqual(portraitOfPerson(member), portraitOfPerson(ada));
  }
});

test("an id's hardware is worked out once and handed back as the same parts", () => {
  const first = robotHardware("crowd-walker.7"), again = robotHardware("crowd-walker.7");
  assert.equal(again, first);
  assert.deepEqual(robotHardware("crowd-walker.8") === first, false);
});

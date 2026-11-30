import assert from "node:assert/strict";
import { test } from "vitest";
import { demo } from "@noopolis/model";
import { robotHardware } from "./robot-design.js";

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
    else delete globalThis.location;
  });
  const { actorPortrait, avatar } = await import("../../../ui/index.js");
  const society = demo();
  const ada = society.people.find((p) => p.id === "ada");
  const portrait = actorPortrait(ada);
  assert.match(portrait, /data-robot="ada"/);
  assert.equal(actorPortrait({ ...ada, name: "Delta", portrait: 6, role: "Coordinator" }), portrait);
  for (const id of ada.teamIds) assert.ok(avatar(society, { ...ada, teamIds: [id] }).includes(portrait));
});

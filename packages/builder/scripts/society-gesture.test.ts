import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { gestureTargets } from "./society-gesture.ts";
import { useThing } from "./society-use.ts";

it("a nod is seen by the people in the room, kept by the one it is for, and stops no work", () => {
  const { world, autonomy, wakes } = setup();
  for (const id of ["lucia", "diego", "alma"]) world.of(id).spot = "kitchen";
  const nod = (to = "@diego") => useThing(world, "lucia", to, "nod", () => {});
  for (const agent of ["lucia", "diego"]) autonomy.startTask(agent, "eat", 300, 0, { place: "flat", room: "kitchen", prop: "table", taskId: agent });
  wakes.length = 0;
  expect(gestureTargets(world, "lucia")).toEqual(["@diego", "@alma"]);
  expect(nod()).toBe("You nod to Diego Ruiz.");
  expect(world.record.at(-1)).toMatchObject({ kind: "gesture", agent: "lucia", to: "diego", action: "nod", place: "flat", room: "kitchen", seenBy: ["diego", "alma"] });
  expect(world.of("diego").gestures).toMatchObject([{ from: "lucia", action: "nod" }]);
  expect(world.of("alma").gestures).toBeUndefined();
  expect(world.of("alma").witnessedNods).toMatchObject([{from:"lucia",toName:"Diego Ruiz"}]);
  expect([...world.activeTasks.keys()]).toEqual(["lucia", "diego"]);
  expect(wakes).toEqual(["diego:a nod"]);
  world.of("diego").spot = "living room";
  expect(nod()).toBe("Diego Ruiz cannot see you.");
  expect(nod("@nico")).toBe("Nico Costa cannot see you.");
  expect(world.record.filter(e => e.kind === "gesture")).toHaveLength(1);
});

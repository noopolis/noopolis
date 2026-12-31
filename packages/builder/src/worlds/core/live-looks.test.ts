import { describe, expect, it, vi } from "vitest";
import { personSchema } from "@noopolis/model";
import { pinLook } from "./look.ts";
import { liveBodyLooks } from "./live-looks.ts";

describe("live body looks", () => {
  it("read the clock once in many lookups and still notice an edit", () => {
    let time = 0, reads = 0;
    const ana = personSchema.parse({ id: "ana", name: "Ana", role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [], bodyLook: "robot" });
    const project = { id: "p", people: [ana] };
    const looks = liveBodyLooks(project, () => { reads++; return time; });
    for (let i = 0; i < 1000; i++) looks("ana");
    expect(reads).toBeLessThan(20);
    expect(looks("ana")).toBe("robot");
    ana.bodyLook = "person";
    time = 500;
    for (let i = 0; i < 70; i++) looks("ana");
    expect(looks("ana")).toBe("person");
  });
  it("tell a child by age, else by their place in the household", () => {
    const of = (id: string, more: object) => personSchema.parse({ id, name: id, role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [], ...more });
    const looks = liveBodyLooks({ id: "p", people: [of("lea", { householdRole: "child" }), of("ben", { age: 8 }), of("ana", { age: 40 }), of("tom", {})] });
    expect(["lea", "ben", "ana", "tom"].map((id) => looks.child!(id))).toEqual([true, true, false, false]);
  });
});

it("automatic city crowds use people only where neither the project nor the person picked a body", t => {
  vi.stubGlobal("location", { search: "" });
  t.onTestFinished(() => { pinLook(null); vi.unstubAllGlobals(); });
  const robot = personSchema.parse({ id: "r", name: "R", role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [], bodyLook: "robot" });
  const project = { id: "p", people: [robot] };
  const looks = liveBodyLooks(project, undefined, "berlin");
  expect(looks("crowd.1")).toBe("person");
  expect(looks("r")).toBe("robot");
  expect(liveBodyLooks(project)("crowd.1")).toBe("robot");
  expect(liveBodyLooks({ ...project, bodyLooks: { mix: [{ look: "robot", share: 1 }] } }, undefined, "berlin")("crowd.1")).toBe("robot");
  for (const look of ["pixel", "current"] as const) {
    pinLook(look);
    expect(looks("crowd.1")).toBe("robot");
  }
});

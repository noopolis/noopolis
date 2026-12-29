import { describe, expect, it } from "vitest";
import { personSchema } from "@noopolis/model";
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

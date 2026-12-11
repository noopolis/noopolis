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
});

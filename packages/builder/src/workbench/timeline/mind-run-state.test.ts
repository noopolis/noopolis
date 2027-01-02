import { describe, expect, it } from "vitest";
import { emptySociety, setPayroll, type Society } from "@noopolis/model";
import { applyMindEvent, mindRunKey, NO_MINDS, wakeWarning, type MindRun } from "./mind-run-state.ts";

const names = (id: string): string => ({ mara: "Mara", julian: "Julián" })[id] ?? id;

describe("the minds the clock shows", () => {
  it("does not broadcast a listener's version of a sentence as another action", () => {
    expect(applyMindEvent(NO_MINDS, { kind: "heard", agent: "mara", text: "Where..." }, names)).toBe(NO_MINDS);
  });
  it("keeps the wake's warning through the run's own notes, so a quiet inner mind says why", () => {
    const warning = wakeWarning([], ["Mara", "Julián"]);
    expect(warning).toBe("No chat model, so the inner parts of Mara, Julián stay quiet and they follow their rules. Set one up in Settings > Providers.");
    let run: MindRun = { ...NO_MINDS, phase: "running", note: "started", warning };
    run = applyMindEvent(run, { kind: "state", phase: "running", note: "started" }, names);
    run = applyMindEvent(run, { kind: "state", phase: "running", note: "thinking" }, names);
    expect(run.warning).toBe(warning);
    expect(run.note).toBe("thinking");
  });

  it("shows how far the morning before the first step is, until the people are through it", () => {
    const run = applyMindEvent({ ...NO_MINDS, phase: "running" }, { kind: "state", phase: "running", note: "Running morning at 07:35", morning: "07:35" }, names);
    expect(run.morning).toBe("07:35");
    expect(applyMindEvent(run, { kind: "state", phase: "running", note: "started" }, names).morning).toBeUndefined();
  });

  it("names the speaker and the part a council followed, never the parts' advice", () => {
    let run = applyMindEvent(NO_MINDS, { kind: "say", agent: "julian", where: "the flat", text: "Nico lent me the rent." }, names);
    run = applyMindEvent(run, { kind: "council", agent: "julian", council: { agent: "julian", place: "flat", time: "07:00", beat: 3, heard: [], winner: "Shadow", said: "Nico lent me the rent.",
      pushes: [{ part: "Persona", text: "Joke about it." }, { part: "Shadow", text: "Admit the loan." }] } }, names);
    expect(run.lines).toEqual([
      { agent: "Julián", text: "says at the flat: “Nico lent me the rent.”", kind: "say" },
      { agent: "Julián", text: "inner council: followed Shadow (Persona, Shadow spoke)", kind: "council" },
    ]);
  });

  it("wakes the minds again when a place's payment or payroll changes while the city plays, so its till opens", () => {
    const s: Society = { ...emptySociety("Corner"), teams: [{ id: "cafe", name: "Corner Café", parentId: null, color: "gold", description: "", mode: "swarm", dynamics: "" }],
      people: [{ id: "lea", name: "Lea", role: "", story: "", goal: "", instructions: "", teamIds: ["cafe"], tools: [] }], liveSession: { banking: { balance: 100, creditLimit: 200 } } };
    const before = mindRunKey(s, s.people, "");
    const team = s.teams[0];
    if (team) setPayroll(team, {});
    expect(mindRunKey(s, s.people, "")).not.toBe(before);
    expect(mindRunKey(s, [], "")).toBe("");
  });
});

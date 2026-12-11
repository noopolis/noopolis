import { describe, expect, it } from "vitest";
import { applyMindEvent, NO_MINDS, wakeWarning, type MindRun } from "./mind-run-state.ts";

const names = (id: string): string => ({ mara: "Mara", julian: "Julián" })[id] ?? id;

describe("the minds the clock shows", () => {
  it("keeps the wake's warning through the run's own notes, so a quiet inner mind says why", () => {
    const warning = wakeWarning([], ["Mara", "Julián"]);
    expect(warning).toBe("No chat model, so the inner parts of Mara, Julián stay quiet and they follow their rules. Set one up in Settings > Providers.");
    let run: MindRun = { ...NO_MINDS, phase: "running", note: "started", warning };
    run = applyMindEvent(run, { kind: "state", phase: "running", note: "started" }, names);
    run = applyMindEvent(run, { kind: "state", phase: "running", note: "thinking" }, names);
    expect(run.warning).toBe(warning);
    expect(run.note).toBe("thinking");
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
});

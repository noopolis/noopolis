import { describe, expect, it } from "vitest";
import { addCouncil, addStep, innerTalks, momentOf, noteInnerStep, talkAt, type InnerTalk } from "./inner-talk.ts";
import { setReplayTick } from "./replay-tick.ts";

const council = { agent: "mara", place: "flat", time: "07:12", beat: 4, heard: ["Julián: Coffee?"], winner: "Shadow", said: "Who called you twice?" };

// Mara's council on beat 4: Persona thinks at tick 10 and speaks at 11, Shadow at 12 and 13, Mara decides at 14 and
// says the line at 15.
function maraCouncil(): InnerTalk[] {
  let talks: InnerTalk[] = [];
  talks = addStep(talks, "mara", 4, { part: "Persona" }, 10);
  talks = addStep(talks, "mara", 4, { part: "Persona", text: "Keep it light." }, 11);
  talks = addStep(talks, "mara", 4, { part: "Shadow" }, 12);
  talks = addStep(talks, "mara", 4, { part: "Shadow", text: "Ask about Nico." }, 13);
  talks = addStep(talks, "mara", 4, { part: "Mara", decide: true }, 14);
  return addCouncil(talks, { ...council, pushes: [] }, 15);
}

describe("inner talk", () => {
  it("keeps a council step by step, each part in turn, then the line said", () => {
    const [talk] = maraCouncil();
    expect(talk).toMatchObject({ agent: "mara", beat: 4, tick: 10, time: "07:12", heard: ["Julián: Coffee?"] });
    const moment = momentOf(talk!);
    expect(moment.voices.map((step) => step.part + ": " + step.text)).toEqual(["Persona: Keep it light.", "Shadow: Ask about Nico."]);
    expect(moment.said).toMatchObject({ part: "Shadow", text: "Who called you twice?" });
    expect(moment.thinking).toBeUndefined();
  });

  it("shows the council as it stood at a moment of the timeline", () => {
    const [talk] = maraCouncil();
    expect(talkAt(talk!, 9)).toBeNull();
    const early = momentOf(talkAt(talk!, 12)!);
    expect(early.voices.map((step) => step.part)).toEqual(["Persona"]);
    expect(early.thinking).toMatchObject({ kind: "think", part: "Shadow" });
    expect(early.said).toBeUndefined();
    expect(momentOf(talkAt(talk!, 14)!).thinking).toMatchObject({ kind: "decide", part: "Mara" });
    expect(momentOf(talkAt(talk!, 15)!).said?.text).toBe("Who called you twice?");
  });

  it("marks a council whose line was turned down, and fills one seen only once it ended", () => {
    const dropped = addStep(addStep([], "julian", 2, { part: "Persona", text: "Joke." }, 3), "julian", 2, { dropped: "As an assistant I wait.", why: "it breaks the scene" }, 4);
    expect(momentOf(dropped[0]!)).toMatchObject({ dropped: { text: "As an assistant I wait.", why: "it breaks the scene" } });
    const late = addCouncil([], { ...council, pushes: [{ part: "Self", text: "Be honest." }] }, 20);
    expect(momentOf(late[0]!).voices).toEqual([{ kind: "voice", part: "Self", text: "Be honest.", tick: 20 }]);
  });

  it("reads a person's councils at the replay tick of its project", () => {
    noteInnerStep("couple", "julian", 1, { part: "Anima" }, 5);
    noteInnerStep("couple", "julian", 1, { part: "Anima", text: "Ask how she is." }, 6);
    noteInnerStep("couple", "julian", 3, { part: "Anima" }, 9);
    expect(innerTalks("couple", "julian").map((talk) => talk.beat)).toEqual([1, 3]);
    setReplayTick("couple", 5);
    expect(innerTalks("couple", "julian").map((talk) => [talk.beat, talk.steps.length])).toEqual([[1, 1]]);
    setReplayTick("couple", undefined);
    expect(innerTalks("couple", "mara")).toEqual([]);
  });
});

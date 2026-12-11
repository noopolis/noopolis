import { describe, expect, it } from "vitest";
import { setAgentMind, settleBodies } from "./agent-body.ts";
import { innerParts, jungianParts, partId, setInnerModel, setInnerParts, validMindParts } from "./inner-mind.ts";
import { emptySociety } from "./model.ts";
import { validateSociety } from "./validation.ts";
import { personSchema, type Person, type Society } from "./schema.ts";

const person = (): Person => ({ id: "mara", name: "Mara", role: "Teacher", story: "", goal: "", instructions: "", teamIds: [], tools: [] });

describe("inner mind", () => {
  it("casts Persona, Ego, Shadow and Self with the Anima or the Animus", () => {
    expect(jungianParts("animus").map((part) => part.name)).toEqual(["Persona", "Ego", "Shadow", "Self", "Animus"]);
    expect(jungianParts("anima").map((part) => part.id)).toEqual(["persona", "ego", "shadow", "self", "anima"]);
    expect(jungianParts("anima").every((part) => part.voice.length > 20)).toBe(true);
  });

  it("keeps parts and their model in the mind settings, which the schema accepts", () => {
    const mara = person();
    setInnerParts(mara, jungianParts("animus"));
    setInnerModel(mara, "ollama/qwen3");
    expect(innerParts(mara)).toHaveLength(5);
    expect(personSchema.safeParse(mara).success).toBe(true);
    // Changing the body or rules keeps the parts: they are not a body.
    setAgentMind(mara, { body: "mechanical", rules: "stochastic" });
    expect(mara.mind).toMatchObject({ rules: "stochastic", model: "ollama/qwen3" });
    expect(innerParts(mara)).toHaveLength(5);
    settleBodies({ projectType: "society", people: [mara] } as Pick<Society, "projectType" | "people"> as Society);
    expect(innerParts(mara)).toHaveLength(5);
  });

  it("drops the parts' model with the last part, and the mind when nothing is left", () => {
    const mara = person();
    setInnerParts(mara, jungianParts("animus"));
    setInnerModel(mara, "ollama/qwen3");
    setInnerParts(mara, []);
    expect(mara.mind).toBeUndefined();
  });

  it("opens a saved design whose people have inner parts, and rejects broken parts", () => {
    const mara = person();
    setInnerParts(mara, jungianParts("animus"));
    setInnerModel(mara, "local/qwen");
    const opened = validateSociety({ ...emptySociety("Flat"), people: [mara] });
    expect(innerParts(opened.people[0] ?? person())).toHaveLength(5);
    expect(validMindParts([{ id: "a", name: "A", voice: "" }, { id: "a", name: "B", voice: "" }])).toBe(false);
    expect(validMindParts([{ id: "a", name: " ", voice: "" }])).toBe(false);
  });

  it("names a new part's id from its name without clashing", () => {
    expect(partId("Inner Critic", jungianParts("anima"))).toBe("inner-critic");
    expect(partId("Shadow", jungianParts("anima"))).toBe("shadow-2");
  });
});

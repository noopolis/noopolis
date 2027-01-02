import { describe, expect, it } from "vitest";
import { IN_WORLD, inWorld } from "./in-world.ts";

describe("in-world lines", () => {
  it("drops lines that name AI/simulation machinery while keeping ordinary everyday words", () => {
    expect(inWorld("Leo Silva, the mechanical body from North School, stays at their school.")).toBeNull();
    expect(inWorld("As an AI model I cannot go outside.")).toBeNull();
    expect(inWorld("As a language model I cannot help.")).toBeNull();
    expect(inWorld("The NPC agents keep to the simulation.")).toBeNull();
    expect(inWorld("As an agent in this simulation, I stay put.")).toBeNull();
    expect(inWorld("As an assistant I stay put.")).toBeNull();
    expect(inWorld("How can I assist? I am your assistant.")).toBeNull();
    expect(inWorld("I'm sorry, I didn't go. How can I assist you today?")).toBeNull();
    expect(inWorld("This LLM chatbot runs on an algorithm.")).toBeNull();
    expect(inWorld("Leo lingers at North School after the bell, grading papers.")).toBe("Leo lingers at North School after the bell, grading papers.");
    expect(inWorld("Everybody at the bakery waves to Mina.")).toBe("Everybody at the bakery waves to Mina.");
    expect(inWorld("My whole body aches after carrying those bags.")).toBe("My whole body aches after carrying those bags.");
    expect(inWorld("Did you catch the program on Radio Mitre?")).toBe("Did you catch the program on Radio Mitre?");
    expect(inWorld("The heater has a mechanical fault again.")).toBe("The heater has a mechanical fault again.");
    expect(inWorld("That old model of Peugeot is still parked outside.")).toBe("That old model of Peugeot is still parked outside.");
    expect(inWorld("The pharmacy assistant held back a box of paracetamol.")).toBe("The pharmacy assistant held back a box of paracetamol.");
    expect(inWorld("")).toBeNull();
    expect(IN_WORLD).not.toContain("bodies");
  });
});

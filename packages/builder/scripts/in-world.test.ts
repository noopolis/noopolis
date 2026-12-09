import { describe, expect, it } from "vitest";
import { inWorld } from "./in-world.ts";

describe("in-world lines", () => {
  it("drops lines that name the machinery and keeps life in the city", () => {
    expect(inWorld("Leo Silva, the mechanical body from North School, stays at their school.")).toBeNull();
    expect(inWorld("As an AI model I cannot go outside.")).toBeNull();
    expect(inWorld("The NPC agents keep to the simulation.")).toBeNull();
    expect(inWorld("How can I assist? I am your assistant.")).toBeNull();
    expect(inWorld("I'm sorry, I didn't go. How can I assist you today?")).toBeNull();
    expect(inWorld("Leo lingers at North School after the bell, grading papers.")).toBe("Leo lingers at North School after the bell, grading papers.");
    expect(inWorld("Everybody at the bakery waves to Mina.")).toBe("Everybody at the bakery waves to Mina.");
    expect(inWorld("")).toBeNull();
  });
});

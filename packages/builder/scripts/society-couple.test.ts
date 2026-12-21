// A whole mind run on the scripted test model, with the real Daimon payload: Mara and Julián, mechanical bodies whose
// minds are inner councils, share one flat. Each line comes after a private council; they take turns; both histories
// hold every line once, and no part is ever heard.
import { describe, expect, it } from "vitest";
import type { AgentMindSpec } from "./society-bodies.ts";
import { loadMindModule } from "./mind-payload.ts";
import { startSociety, type SocietyEvent } from "./society-mind.ts";
import { societyModule, type SocietyModule } from "./society-payload.ts";

const parts = [{ name: "Persona", voice: "Keeps it light." }, { name: "Shadow", voice: "Holds the secret." }];
const person = (id: string, name: string): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home: "flat", parts });
const inMemory = (mind: SocietyModule): SocietyModule => ({ ...mind, openBrowserMemory: (options) => mind.openBrowserMemory({ ...options, ledger: "memory" }) });
const test = { source: "test", ref: "test", provider: "faux", model: "faux-1" } as const;

describe("a couple whose minds are inner councils", () => {
  it("deliberates privately, takes turns, and keeps every spoken line once in both histories", async () => {
    const mind = inMemory(societyModule(await loadMindModule() as unknown as Record<string, unknown>));
    const agents = [person("mara", "Mara"), person("julian", "Julián")];
    const said: { agent: string; text: string }[] = [];
    const councils: string[] = [];
    let finish = (): void => undefined;
    const done = new Promise<void>((resolve) => { finish = resolve; });
    const post = (event: SocietyEvent): void => {
      if (event.kind === "council") councils.push(event.agent + ":" + event.council.winner + ":" + event.council.pushes.length);
      if (event.kind !== "say") return;
      said.push({ agent: event.agent, text: event.text });
      if (said.length === 4) finish();
    };
    // Mechanical bodies: their models are their minds' only, and no narrator is set up.
    const started = await startSociety(mind, { agents, places: [{ id: "flat", name: "The flat", kind: "home" }], models: { mara: test, julian: test }, narrator: null, local: null, seed: "flat", beatMs: 5, post });
    const at = { place: "flat", moving: false };
    started.observe({ time: "10:00", minute: 600, agents: agents.map((a) => ({ id: a.id, ...at })) });
    await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 20000))]);
    started.stop();
    expect(said.map((line) => line.agent)).toEqual(["mara", "julian", "mara", "julian"]);
    expect(councils).toEqual(["mara:Persona:2", "julian:Persona:2", "mara:Persona:2", "julian:Persona:2"]);
    for (const id of ["mara", "julian"]) {
      const history = await started.history(id);
      expect(history.messages.map((message) => message.from + ": " + message.text)).toEqual(said.map((line) => line.agent + ": " + line.text));
      expect(history.messages.map((message) => message.room)).toEqual(said.map((line) => (line.agent === id ? "said:" : "heard:") + "flat"));
    }
    expect(started.councils("julian").map((council) => council.said)).toEqual(said.filter((line) => line.agent === "julian").map((line) => line.text));
    // The parts' advice never reaches the world: nobody heard "Keep it kind."
    const world = (await started.files()).find((file) => file.path.endsWith("world.jsonl"))?.text ?? "";
    expect(world).not.toContain("Keep it kind");
  }, 30000);
});

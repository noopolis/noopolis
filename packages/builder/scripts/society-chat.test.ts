// What the observer's chat gets from a whole mind run on the scripted test model: every line said aloud, the talk and
// the narrator voices alike, lands in the Moltnet room of the place it was said in, with the tick and clock time it
// was said at, so the chat holds everything the speech bubbles showed. A line said on setting off joins the room of the
// place it was chosen at.
import { placeRoom } from "@noopolis/model";
import { describe, expect, it } from "vitest";
import type { AgentMindSpec } from "./society-bodies.ts";
import { loadMindModule } from "./mind-payload.ts";
import { startSociety, type SocietyEvent } from "./society-mind.ts";
import { societyModule, type SocietyModule } from "./society-payload.ts";

const parts = [{ name: "Persona", voice: "Keeps it light." }, { name: "Shadow", voice: "Holds the secret." }];
const person = (id: string, name: string, extra: Partial<AgentMindSpec> = {}): AgentMindSpec =>
  ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home: "flat", ...extra });
const inMemory = (mind: SocietyModule): SocietyModule => ({ ...mind, openBrowserMemory: (options) => mind.openBrowserMemory({ ...options, ledger: "memory" }) });
const test = { source: "test", ref: "test", provider: "faux", model: "faux-1" } as const;

describe("the chat of a run", () => {
  it("files every line said aloud, talk and narrator voice, in its place's room at the moment it was said", async () => {
    const mind = inMemory(societyModule(await loadMindModule() as unknown as Record<string, unknown>));
    const agents = [person("mara", "Mara", { parts }), person("julian", "Julián", { parts }), person("noor", "Noor", { voice: true }), person("omar", "Omar", { voice: true })];
    const spoken: string[] = [];
    const messages: Extract<SocietyEvent, { kind: "message" }>[] = [];
    let finish = (): void => undefined;
    const done = new Promise<void>((resolve) => { finish = resolve; });
    const post = (event: SocietyEvent): void => {
      if ((event.kind === "say" || event.kind === "voice") && event.agent !== undefined) spoken.push(event.agent + ": " + event.text);
      if (event.kind === "message") messages.push(event);
      const voiced = ["noor: ", "omar: "].every((who) => spoken.some((line) => line.startsWith(who)));
      if (spoken.length >= 4 && voiced && messages.length >= spoken.length) finish();
    };
    const started = await startSociety(mind, {
      agents, places: [{ id: "flat", name: "The flat", kind: "home" }], models: { mara: test, julian: test }, narrator: test, local: null, seed: "flat", beatMs: 5, post,
    });
    const at = { place: "flat", moving: false };
    // Omar is on his way in: his line is filed under where he is headed.
    started.observe({ time: "10:00", minute: 600, tick: 42, agents: agents.map((a) => (a.id === "omar" ? { id: a.id, to: "flat", moving: true } : { id: a.id, ...at })) });
    await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 20000))]);
    started.stop();
    expect(spoken.some((line) => line.startsWith("noor: "))).toBe(true);
    expect(spoken.some((line) => line.startsWith("omar: "))).toBe(true);
    expect(messages.map((message) => message.agent + ": " + message.text)).toEqual(expect.arrayContaining(spoken));
    for (const message of messages) {
      expect(message.room).toBe(placeRoom("flat"));
      expect(message.tick).toBe(42);
      expect(message.time).toBe("10:00");
    }
  }, 30000);
});

import { describe, expect, it } from "vitest";
import { fakeStream, scriptSteps } from "./society-fake.ts";
import type { SocietyModule } from "./society-payload.ts";

describe("scripted test minds", () => {
  // An agent's brief joins her instructions and her day with spaces: the script ends with its last step.
  it("reads a script's steps and stops where the brief goes on", () => {
    const brief = 'Care for the house.\nScript: say {"on":"phone","to":"@wim","text":"Dinner? {or | not}"} | say {"on":"agora","text":"Quiet."} You live at the De Vries household.';
    expect(scriptSteps(brief)).toEqual([
      { name: "say", arguments: { on: "phone", to: "@wim", text: "Dinner? {or | not}" } },
      { name: "say", arguments: { on: "agora", text: "Quiet." } },
    ]);
    expect(scriptSteps("Script: look | sleep")).toEqual([{ name: "look", arguments: {} }, { name: "sleep", arguments: {} }]);
  });

  it("calls an unheard shout once more and uses in the same wake what the hand took", async () => {
    const sent: { type: string; name?: string; text?: string }[] = [];
    const mind = { createAssistantMessageEventStream: () => ({ push: () => undefined, end: () => undefined }),
      fauxAssistantMessage: (content: typeof sent) => { sent.push(...content); return {}; } } as unknown as SocietyModule;
    const spec = { id: "gus", name: "Gus", body: "llm", rules: "deterministic", voice: false, home: "h",
      brief: 'Script: say {"text":"Max!","volume":"shout"} | say {"text":"Tea?"} | take {"item":"coffee"} | use {"thing":"coffee","action":"drink"} | read {}' } as const;
    const stream = fakeStream(mind, spec, [spec], []);
    const next = (result?: string) => {
      void stream({} as never, { messages: [{ role: "user", content: "wake" }, ...(result === undefined ? [] : [{ role: "toolResult", content: result }])] } as never, {} as never);
      const last = sent.at(-1);
      return last?.name ?? last?.text;
    };
    expect([next(), next("Said aloud. Nobody awake in sight."), next(), next("Said aloud. Nobody awake in sight.")]).toEqual(["say", "Not yet.", "say", "Done."]);
    // Words to oneself are said once.
    expect([next(), next("Said aloud. Nobody awake in sight.")]).toEqual(["say", "Done."]);
    expect([next(), next("Nothing like that is held out to you."), next(), next("You take the coffee."), next("You drink."), next()]).toEqual(["take", "Not yet.", "take", "use", "Done.", "read"]);
  });
});

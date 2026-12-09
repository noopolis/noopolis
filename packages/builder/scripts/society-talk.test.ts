import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts } from "./society-bodies.ts";
import type { MoltnetMessage } from "./society-payload.ts";
import { placeRoom, roomTalk, scopedTalk, spokenLine } from "./society-talk.ts";

const agent = (id: string, name: string, voice = true): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice, home: "home" });
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** Ada and Bo at the office, Cy still walking there, Di there without a voice; seven beats of talk. */
async function office(speak: (system: string, prompt: string) => Promise<string>, adaVoice?: string) {
  const agents = [{ ...agent("ada", "Ada"), ...(adaVoice ? { soul: adaVoice } : {}) }, agent("bo", "Bo"), agent("cy", "Cy"), agent("di", "Di", false)];
  const where: Record<string, Whereabouts> = { ada: { place: "office", moving: false }, bo: { place: "office", moving: false }, cy: { to: "office", moving: true }, di: { place: "office", moving: false } };
  const rooms = new Map<string, MoltnetMessage[]>();
  const said: string[] = [];
  const talk = roomTalk({
    agents,
    view: { time: "09:00", minute: 540, places: [{ id: "office", name: "The Office", kind: "work" }], where: (id) => where[id] ?? { moving: false } },
    transport: {
      roomMessages: async (id, page) => ({ messages: (rooms.get(id) ?? []).slice(-(page as { limit: number }).limit) }),
      send: async (body) => {
        const sent = body as { from: { id: string }; target: { room_id: string }; parts: { text: string }[] };
        rooms.set(sent.target.room_id, [...rooms.get(sent.target.room_id) ?? [], { from: { id: sent.from.id }, parts: sent.parts }]);
      },
    },
    speak,
    said: (who, place, text) => said.push(who + "@" + place + ": " + text),
    failed: (error) => { throw error; },
  });
  for (let beat = 0; beat < 7; beat += 1) { talk(beat); await settle(); await settle(); }
  return { said, room: rooms.get(placeRoom("office")) ?? [] };
}

describe("room talk", () => {
  it("has voiced agents in one place take turns, each line answering what was said", async () => {
    const prompts: string[] = [];
    const { said, room } = await office(async (system, prompt) => {
      prompts.push(prompt);
      const me = /You are (\w+)/.exec(system)?.[1] ?? "";
      const last = /^(\w+): /m.exec(prompt.split("\n").at(-2) ?? "");
      return me + ": \"" + (last ? "Yes " + last[1] + ", " + ["one", "two", "three", "four"][prompts.length - 1] : "Morning all") + "\"\nextra";
    });
    expect(said).toEqual(["ada@office: Morning all", "bo@office: Yes Ada, two", "ada@office: Yes Bo, three", "bo@office: Yes Ada, four"]);
    expect(prompts[0]).toBe("Ada:");
    expect(prompts[1]).toBe("Ada: Morning all\nBo:");
    expect(room.map((message) => message.from?.id)).toEqual(["ada", "bo", "ada", "bo"]);
  });

  it("speaks each line in the speaker's own voice from its profile", async () => {
    const systems: string[] = [];
    const noir = "# Noir narrator\n\nClipped noir style, one sharp image per line.";
    await office(async (system) => { systems.push(system); return "Rain again. " + systems.length; }, noir);
    const [ada, bo] = systems;
    expect(ada).toMatch(/^You are Ada\./);
    expect(ada).toContain("Speak in your own voice:\n" + noir);
    expect(bo).toMatch(/^You are Bo\./);
    expect(bo).not.toContain("voice");
  });

  it("drops a line that only repeats one already said", async () => {
    const { said } = await office(async () => "Hello there! How can I help?");
    expect(said).toEqual(["ada@office: Hello there! How can I help?"]);
  });

  it("drops a line that talks about the machinery instead of the city", async () => {
    const { said, room } = await office(async () => "As an agent in this simulation, I stay put.");
    expect(said).toEqual([]);
    expect(room).toEqual([]);
  });

  it("keeps only the spoken line", () => {
    expect(spokenLine("**Ada**: \"Hi Bo.\"\nNotes", "Ada")).toBe("Hi Bo.");
    expect(spokenLine("\n“See you at lunch”", "Ada")).toBe("See you at lunch");
    const long = "Great day too, Mina. I'm busy planning today's activities for the class project and discussing our upcoming exams. How about you? What is your plan for the rest of the week at school";
    expect(spokenLine(long, "Ada")).toBe("Great day too, Mina. I'm busy planning today's activities for the class project and discussing our upcoming exams. How about you?");
    expect(spokenLine("word ".repeat(50), "Ada")).toMatch(/^(word ){31}word\.\.\.$/);
  });

  it("holds Moltnet tools to the agent's own network and rooms, and leaves other tools alone", async () => {
    const send = { name: "moltnet_send", execute: async () => ({ content: [], details: {} }),
      parameters: { type: "object", required: ["network", "target", "text"], properties: { network: { type: "string" }, target: { type: "string" }, text: { type: "string", minLength: 1 } } } };
    const go = { name: "world_go", execute: send.execute, parameters: { type: "object", properties: { place: { type: "string" } } } };
    const [scoped, same] = scopedTalk([send, go], "local", ["room:ada--bo", "room:place-office"]);
    expect(scoped?.parameters).toEqual({ ...send.parameters, properties: { network: { type: "string", enum: ["local"] }, target: { type: "string", enum: ["room:ada--bo", "room:place-office"] }, text: { type: "string", minLength: 1 } } });
    expect(scoped?.execute).toBe(send.execute);
    expect(same).toBe(go);
  });
});

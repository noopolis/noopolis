import { expect, test } from "vitest";
import { engineModule } from "./live-engine.ts";
import type { LiveSession, SessionInput } from "./live-types.ts";

const agent = (name: string) => JSON.stringify({
  spawnfile_version: "0.1", kind: "agent", name, runtime: "openclaw", workspace: { docs: { system: "AGENTS.md" } },
  surfaces: { moltnet: [{ network: "local", rooms: { shop: { wake: "all" } } }] },
});
const say = (text: string) => [{ weight: 1, action: { type: "say", network: "local", room: "shop", text } }];
const input: SessionInput = {
  settings: { version: 1, ticks: 80, startMinute: 0, warnings: [], world: "Simfile" },
  world: 'simfile_version: "0.2"\nname: shop\nclock: { seed: morning, tick: 1s }\nplaces: { shop: {} }\npresence: { lea: shop, max: shop }\n',
  seed: "repeat", organizationRoot: "", publicVariables: [], places: {}, privateVehicles: null,
  manifests: {
    Spawnfile: JSON.stringify({
      spawnfile_version: "0.1", kind: "team", name: "market", mode: "swarm",
      members: ["lea", "max"].map(id => ({ id, ref: "./agents/" + id })),
      networks: [{ id: "local", provider: "moltnet", rooms: [{ id: "shop", members: ["lea", "max"] }],
        server: { mode: "managed", listen: { bind: "127.0.0.1", port: 8787 }, store: { kind: "memory" }, auth: { mode: "none" } } }],
    }),
    "agents/lea/Spawnfile": agent("lea"), "agents/max/Spawnfile": agent("max"),
    "browser-agents.json": JSON.stringify({ version: 1, decisions: [
      { id: "ask", agent: "lea", tick: 5, choices: say("Ready?") },
      { id: "reply", agent: "max", tick: 38, when: { message: { network: "local", room: "shop" } }, choices: say("Yes.") },
    ] }),
  },
};

test("a jump runs both sides of a scheduled conversation on time and resumes", async () => {
  const engine: { createSession(source: SessionInput): LiveSession } =
    await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const play = engine.createSession(input);
  const steps = Array.from({ length: 60 }, () => play.step());
  expect(steps.filter(s => s.messages.length).map(s => s.sample.tick)).toEqual([5, 38]);
  const expected = steps.flatMap(s => s.messages);
  for (const source of [input, { ...input, cohortIds: ["shoppers"] }]) {
    const jump = engine.createSession(source);
    const landing = jump.seekCoarse!(60);
    expect(landing.messages).toEqual(expected);
    expect(landing.sample.tick).toBe(59);
    expect(jump.step().sample.tick).toBe(60);
  }
});

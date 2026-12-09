import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import { agentMinds } from "./society-minds.ts";

const stored = new Map<string, string>();
const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };
afterEach(() => stored.clear());

test("a mind saved with the retired custom body loads as seeded mechanical rules", () => {
  Object.assign(globalThis, { localStorage: storage });
  stored.set("noopolis-minds/p", JSON.stringify({
    a: { body: "custom", rules: "deterministic", voice: true },
    b: { body: "llm", rules: "deterministic", voice: false },
  }));
  assert.deepEqual(agentMinds("p"), {
    a: { body: "mechanical", rules: "stochastic", voice: true },
    b: { body: "llm", rules: "deterministic", voice: false },
  });
});

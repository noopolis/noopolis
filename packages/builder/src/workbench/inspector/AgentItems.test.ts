import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptySociety, type Person } from "@noopolis/model";
import { AgentItems } from "./AgentItems.tsx";

const ada: Person = {
  id: "ada", name: "Ada", role: "", portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [], teamIds: [],
  items: [{ id: "cash", kind: "money", label: "cash", count: 4 }, { id: "card", kind: "token", label: "debit card", count: 1 }], clothes: { preset: "warm" }, bank: { balance: 9 },
};
const draw = (liveSession?: Record<string, unknown>): string =>
  renderToStaticMarkup(createElement(AgentItems, { s: { ...emptySociety("Town"), people: [ada], ...(liveSession && { liveSession }) }, person: ada }));

test("the Look tab hides a loadout's parts a city has not installed, and always offers an outfit", () => {
  const bare = draw();
  assert.match(bare, /aria-label="cash, 4"/);
  assert.doesNotMatch(bare, /debit card|aria-label="Bank"/);
  assert.match(bare, /aria-label="Outfit"/, "an outfit is picked right here; the first pick turns clothing on");
  assert.match(bare, /first pick turns clothing on/);
  const full = draw({ banking: { balance: 100, creditLimit: 200 }, clothing: {} });
  assert.match(full, /aria-label="debit card"/);
  assert.match(full, /aria-label="Bank"/);
  assert.match(full, /aria-label="Outfit"/);
});

import assert from "node:assert/strict";
import { test } from "vitest";
import { RUMOR_WARNING } from "@noopolis/model";
import { pairedChart } from "./rumor-compare.ts";

test("the paired chart flags identical curves even when the final reach alone cannot distinguish them", () => {
  const curves = { people: 68, byChannel: {}, heard: [3, 5, 6], repeating: [3, 3, 5], shelvesEmpty: -1 };
  const labels = ["LLM", "k = 1", "k = 2"];
  const lines = labels.map((label, i) => ({ label, hash: String(i), curves: i === 2 ? { ...curves, repeating: [3, 3, 4] } : curves }));
  const html = pairedChart(lines, "group", "seed-1");
  assert.ok(html.includes(RUMOR_WARNING));
  assert.ok(html.includes("LLM and k = 1 overlap at all 3 ticks"));
  assert.ok(!html.includes("LLM and k = 2 overlap"));
  assert.ok(html.indexOf('<path class="s0"') < html.indexOf('<path class="s1"'));
});

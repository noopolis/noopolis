import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { rewound, thinkingText, applyMindEvent, type MindRun } from "./mind-run-state.ts";
import { SessionFeedTab } from "./SessionActivityTabs.tsx";
import type { LogLine } from "./live-log.ts";

const quiet: MindRun = { phase: "running", note: "", warning: "", lines: [], thinking: [] };

test("a mind's line names the person as the line arrives, with the sim time it acted at", () => {
  const people = new Map<string, string>();
  const nameOf = (agent: string): string => people.get(agent) ?? agent;
  // The person joins (or is renamed) after the minds woke: the line still names them.
  people.set("ava-rivera-d621dd14", "Maya Lindqvist");
  const run = applyMindEvent(quiet, { kind: "act", agent: "ava-rivera-d621dd14", text: "walks to Growth", reason: "its own decision", time: "11:20" }, nameOf, 7536);
  assert.deepEqual(run.lines, [{ agent: "Maya Lindqvist", text: "walks to Growth (its own decision)", kind: "act", time: "11:20", tick: 7536 }]);
  const html = renderToStaticMarkup(createElement(SessionFeedTab, { entries: [], warnings: [], minds: run }));
  assert.match(html, /<span class="activity-log-time">11:20<\/span><b>Maya Lindqvist<\/b>/);
  assert.doesNotMatch(html, /ava-rivera/);
});

test("a reset or a jump back clears the minds' lines from later ticks", () => {
  const nameOf = (agent: string): string => agent;
  let run = applyMindEvent(quiet, { kind: "act", agent: "maya", text: "walks to Growth", time: "08:00" }, nameOf, 100);
  run = applyMindEvent(run, { kind: "act", agent: "maya", text: "walks home", time: "17:30" }, nameOf, 900);
  assert.deepEqual(rewound(run, 500).lines.map((line) => line.text), ["walks to Growth"]);
  assert.deepEqual(rewound(run, 0).lines, []);
});

test("the Minds section says who is thinking, and nothing between thoughts", () => {
  const nameOf = (agent: string): string => ({ maya: "Maya Lindqvist", theo: "Theo Brandt" })[agent] ?? agent;
  let run = applyMindEvent(quiet, { kind: "state", phase: "running", note: "thinking", agent: "maya" }, nameOf);
  run = applyMindEvent(run, { kind: "state", phase: "running", note: "thinking", agent: "theo" }, nameOf);
  assert.equal(thinkingText(run.thinking), "Maya Lindqvist and Theo Brandt are thinking");
  const draw = (minds: MindRun): string => renderToStaticMarkup(createElement(SessionFeedTab, { entries: [], warnings: [], minds }));
  assert.match(draw(run), /Maya Lindqvist and Theo Brandt are thinking/);
  run = applyMindEvent(run, { kind: "state", phase: "running", note: "thought", agent: "maya" }, nameOf);
  run = applyMindEvent(run, { kind: "state", phase: "running", note: "thought", agent: "theo" }, nameOf);
  assert.equal(run.thinking.length, 0);
  const html = draw(run);
  assert.doesNotMatch(html, /thinking|thought/);
});

test("the crowd stays out of the Feed until asked for, and never pushes the cast's lines out", async () => {
  const { keepFeed } = await import("./live-log.ts");
  const cast: LogLine = { tick: 1, time: "08:00", text: "Lena left Home", parts: ["Lena left Home"] };
  const drivers: LogLine[] = Array.from({ length: 200 }, (_, at) => ({ tick: 2 + at, time: "18:50", crowd: true, text: "Rush drivers #" + at + " left Klosterstraße", parts: ["Rush drivers #" + at + " left Klosterstraße"] }));
  const kept = keepFeed([cast, ...drivers]);
  assert.equal(kept[0], cast, "the cast's line outlives two hundred crowd lines");
  assert.equal(kept.filter((line) => line.crowd).length, 80);
  const html = renderToStaticMarkup(createElement(SessionFeedTab, { entries: kept, warnings: [] }));
  assert.match(html, /Lena left Home/);
  assert.doesNotMatch(html, /Rush drivers/);
  assert.match(html, /Show crowd \(80\)/);
});

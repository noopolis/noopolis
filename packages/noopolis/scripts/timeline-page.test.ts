import { expect, it } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "@noopolis/model";
import { timelineHtml } from "./timeline-page.ts";

it("embeds untrusted words as data and never includes the hidden wake prompt", () => {
  const text = "</script><img src=x> & next";
  const trace = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 5,
    worldEvents: [{ tick: 0, kind: "wake", agent: "p", text: "private marker" }, { tick: 1, kind: "say", agent: "p", text }] });
  const html = timelineHtml([{ name: "<label>", ...observerTimeline(trace), passed: false, packId: "check",
    coverage: { noEvidence: [], checkedRules: 0, totalRules: 1, ratio: 0 }, failedGates: [], missingEvidence: ["frames"] }]);
  expect(html).not.toContain("private marker");
  expect(html).not.toContain("<img src=x>");
  expect(html).not.toContain("<label>");
  const data = /id="records">([^<]+)<\/script>/u.exec(html)?.[1] ?? "";
  expect(JSON.stringify(JSON.parse(data))).toContain(text);
  expect(html.match(/<\/script>/gu)).toHaveLength(2);
});

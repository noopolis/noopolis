import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { timeText } from "../shared/index.ts";
import { SessionSummary } from "./SessionSummary.tsx";

const start = (startMinute: number): string | undefined =>
  renderToStaticMarkup(createElement(SessionSummary, { startMinute, step: 0.25, days: 1, season: "Off", decisions: "Rules" }))
    .match(/Start<\/dt><dd><b>([^<]+)<\/b>/)?.[1];

test("the Start tile reads the designed start in whole minutes, as the dock reads tick 0", () => {
  // Saved Amsterdam starts at 02:29:45: the tile and the paused dock both say 02:29, never 02:30.
  for (const [minute, text] of [[149.75, "02:29"], [0, "00:00"], [59.999, "00:59"], [60, "01:00"], [1439.9, "23:59"], [1440.5, "00:00"], [-0.25, "23:59"]] as const) {
    assert.equal(start(minute), text, String(minute));
    if (minute >= 0) assert.equal(start(minute), timeText(minute), "the dock's text for " + minute);
  }
});

import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptySociety, type Team } from "@noopolis/model";
import { StartingConditions, type Source } from "./BranchMoments.tsx";

const team = { id: "home-blackwood", name: "Blackwood home" } as Team;
const at = (present: Source["present"]): string => {
  const html = renderToStaticMarkup(createElement(StartingConditions, { s: emptySociety("Cafe"), team, banking: false, liveTick: 155,
    source: { tick: 155, minute: 432.6, present, money: undefined, saved: true } }));
  return html.match(/At Blackwood home<\/span><b>(.*?)<\/b>/)?.[1] ?? "";
};

test("a drawn frame with nobody in the place reads empty, and only a frame never drawn reads not read", () => {
  assert.equal(at({ "brewed-awakening": ["crema-12", "gus-ledger"] }), "Nobody inside");
  assert.equal(at(undefined), "Not read: the frame was not drawn");
});

test("the card's clock is the saved frame's minute", () => {
  const html = renderToStaticMarkup(createElement(StartingConditions, { s: emptySociety("Cafe"), team, banking: false, liveTick: 155,
    source: { tick: 155, minute: 432.6, present: {}, money: undefined, saved: true } }));
  assert.match(html, /07:12 · tick 155/);
});

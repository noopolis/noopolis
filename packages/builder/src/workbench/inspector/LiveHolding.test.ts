import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptySociety, type Holding } from "@noopolis/model";
import { LiveHoldingView } from "./LiveHolding.tsx";

const holding: Holding = {
  items: [{ id: "cash", kind: "money", label: "cash", count: 12 }, { id: "card", kind: "token", label: "debit card", count: 1 }],
  clothes: { top: "shirt", outerwear: "coat" }, account: { balance: 80, owed: 5, limit: 200 },
};
const draw = (liveSession: Record<string, unknown> | undefined, replaying = false): string => renderToStaticMarkup(createElement(LiveHoldingView, {
  society: { ...emptySociety("Town"), ...(liveSession && { liveSession }) }, holding, replaying, error: "", onEdit: () => undefined,
}));

test("the Live tab shows the outfit and the account only where their packages are installed", () => {
  const bare = draw(undefined);
  assert.match(bare, /aria-label="Items held now"/);
  assert.doesNotMatch(bare, /aria-label="Worn now"|Bank balance|Debit card/);
  const full = draw({ banking: { balance: 100, creditLimit: 200 }, clothing: {} });
  assert.match(full, /aria-label="Worn now"/);
  assert.match(full, /Outerwear: Coat\. Click to change\./);
  assert.match(full, /Bank balance/);
  assert.match(full, /5 of 200/);
  // Money reads first: cash and the bank balance before the items.
  assert.ok(full.indexOf(">Cash<") < full.indexOf("Bank balance") && full.indexOf("Bank balance") < full.indexOf("Items held now"));
  assert.match(full, />Cash<[^]*?>12</);
});

test("a replay shows the moment's holding read-only", () => {
  const html = draw({ banking: { balance: 100, creditLimit: 200 }, clothing: {} }, true);
  assert.match(html, /Held at this moment/);
  assert.doesNotMatch(html, /Give item|Click to change/);
});

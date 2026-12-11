import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptySociety, type Society, type Team } from "@noopolis/model";
import { PlaceMoney } from "./PlaceMoney.tsx";

const cafe: Team = { id: "cafe", name: "Cafe", parentId: null, color: "gold", description: "", mode: "swarm", leadId: null, dynamics: "", groupType: "Team",
  bundles: [{ bundle: "room-with-rules" }, { bundle: "counter-service", params: { staff: ["max"] } }, { bundle: "payroll", params: { till: 300, wage: 40, payday: 17 } }] };
const town = (banking: boolean): Society => ({ ...emptySociety("Town"), teams: [cafe],
  people: [{ id: "max", name: "Max Weber", role: "", portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [], teamIds: ["cafe"] }],
  ...(banking && { liveSession: { banking: { balance: 100, creditLimit: 200 } } }) });
const draw = (s: Society, team: Team): string => renderToStaticMarkup(createElement(PlaceMoney, { s, team }));

test("a shop's sidebar names how customers pay, its till and its staff wages, and offers Banking where it is missing", () => {
  const html = draw(town(true), cafe);
  for (const want of [/role="radio"[^>]*aria-checked="true"[^>]*>Card</, /Customers pay each menu item by debit or credit card/, /aria-label="Pays wages"/, /aria-label="Till opens with"[^>]*value="300"/, /aria-label="Wage a day"[^>]*value="40"/, /Max Weber/]) assert.match(html, want);
  assert.match(draw(town(false), cafe), /Install Banking/);
  assert.equal(draw(town(true), { ...cafe, groupType: "Household" }), "");
});

test("a counter set to cash says so plainly", () => {
  const cash = { ...cafe, bundles: [{ bundle: "room-with-rules" }, { bundle: "counter-service", params: { payment: "cash" } }] };
  const html = draw(town(true), cash);
  assert.match(html, /aria-checked="true"[^>]*>Cash</);
  assert.match(html, /pay each menu item in cash at the till/);
});

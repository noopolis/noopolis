import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import type { ViewState } from "../shared/index.ts";
import { buildNewSimItems, formatKindCounts, groupNewSimSections, initialNewSimId } from "./new-simulation-items.ts";
import { NewSimulation } from "./NewSimulation.tsx";

function stubLocation(t: { onTestFinished(fn: () => void): void }): void {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/studio/") });
  t.onTestFinished(() => {
    if (original) Object.defineProperty(globalThis, "location", original);
    else Reflect.deleteProperty(globalThis, "location");
  });
}

function workspace(): LibraryWorkspace {
  return { ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] };
}

function viewState(start: string): ViewState {
  return { page: "home", start, starterType: "society", memories: new Map(), focus: "" };
}

test("buildNewSimItems groups Ready to run, Real cities, and More starts with truthful distinct details", (t) => {
  stubLocation(t);
  const items = buildNewSimItems(workspace());
  const ready = items.filter((i) => i.section === "ready");
  const cities = items.filter((i) => i.section === "cities");
  const more = items.filter((i) => i.section === "more");

  assert.equal(ready.length, 4);
  assert.equal(ready[0]?.shortName, "Amsterdam");
  assert.ok(ready[0]?.city, "Amsterdam keeps city metadata for residents/empty and area options");
  assert.ok(cities.length >= 6, "includes real cities beyond Amsterdam");
  assert.ok(cities.some((c) => c.id === "berlin"));
  assert.ok(cities.some((c) => c.id === "tokyo"));
  assert.ok(cities.some((c) => c.id === "paris"));
  assert.equal(more[more.length - 1]?.choiceId, "empty-town", "Empty town is the final row");
  assert.ok(more.some((i) => i.kind === "organization"));
  assert.ok(more.some((i) => i.kind === "team"));
  assert.ok(more.some((i) => i.id === "empty-organization"));
  assert.ok(more.some((i) => i.id === "empty-team"));

  for (const item of items) {
    assert.ok(item.question.length > 10, `${item.choiceId} has a scenario question`);
    assert.ok(item.inspectChange.length > 10, `${item.choiceId} has an inspect/change line`);
    assert.notEqual(item.inspectChange, item.description, `${item.choiceId} does not repeat description`);
    assert.notEqual(item.question, item.description, `${item.choiceId} question does not repeat description`);
  }

  const allSections = groupNewSimSections(items, "all");
  assert.deepEqual(allSections.map((s) => s.id), ["ready", "cities", "more"]);
  assert.equal(groupNewSimSections(items, "cities").length, 1);
  assert.equal(initialNewSimId(items, "new"), ready[0]?.id);
  assert.equal(items.find((i) => i.id === initialNewSimId(items, "organization"))?.kind, "organization");
  assert.equal(items.find((i) => i.id === initialNewSimId(items, "team"))?.kind, "team");
});

test("NewSimulation renders Amsterdam expanded by default with tablist filters, single active Start, and clean copy", (t) => {
  stubLocation(t);
  const data = workspace();
  const items = buildNewSimItems(data);
  const html = renderToStaticMarkup(createElement(NewSimulation, { data, ui: viewState("new"), onCreate: () => {} }));

  assert.match(html, /id="blank-project" class="ns-root" data-kind="society" data-scene="template:society-amsterdam"/);
  assert.match(html, /id="starter-title"[^>]*>Amsterdam</);
  assert.match(html, /role="tablist" aria-label="Filter worlds"/);
  assert.equal(html.match(/data-open="true"/g)?.length, 1, "exactly one row open at rest");
  assert.equal(html.match(/data-start-scene=""/g)?.length, 1, "single active Start CTA for the open row");
  assert.match(html, /class="ns-question"/);
  assert.match(html, /<dt>Inspect or change<\/dt>/);
  assert.match(html, new RegExp(`All</span><span class="ns-filter-count">${items.length}</span>`));
  assert.match(html, /Ready<\/span><span class="ns-filter-count">4<\/span>/);
  assert.match(html, /data-action="starter" data-id="presets"/);
  assert.match(html, /data-action="starter" data-id="folder"/);
  assert.match(html, /data-scene-choice="empty-town"/);
  assert.equal(html.match(/Open any row/g)?.length, 1, "instruction appears once, not repeated in section notes");

  const phoneCss = readFileSync(new URL("../../../styles/new-simulation-options.css", import.meta.url), "utf8");
  assert.match(phoneCss, /@media \(max-width: 600px\)[\s\S]*\.ns-row-name\s*\{[\s\S]*flex:\s*1 0 100%[\s\S]*white-space:\s*normal/, "phone rows wrap full world titles above metadata");

  for (const forbidden of [/Emil/i, /Kowalski/i, /v35-option/i, /v34-stage/i, /\u2014/]) {
    assert.doesNotMatch(html, forbidden);
  }
});

test("NewSimulation opens the matching kind row with accurate kind-specific labels and defaults", (t) => {
  stubLocation(t);
  const data = workspace();
  const items = buildNewSimItems(data);

  // Every team row uses standardized person/people wording (no mixed members/people).
  for (const team of items.filter((i) => i.kind === "team")) {
    assert.match(team.countLabel, /^\d+ (person|people)$/, `${team.name} uses standardized team count`);
  }

  // Legitimate scene vs team/organization entries for Brewed Awakening and Clank & Slop remain distinct.
  assert.ok(items.some((i) => i.name.includes("Brewed Awakening") && i.badge === "Scene"));
  assert.ok(items.some((i) => i.name.includes("Clank") && i.badge === "Scene"));
  assert.ok(items.some((i) => i.name.includes("Clank") && i.kind === "organization"));

  // Organization and team routes never show society-only Empty map / places wording or "Empty organization society".
  for (const kind of ["organization", "team"] as const) {
    const html = renderToStaticMarkup(createElement(NewSimulation, { data, ui: viewState(kind), onCreate: () => {} }));
    assert.match(html, new RegExp(`id="blank-project" class="ns-root" data-kind="${kind}"`));
    assert.equal(html.match(/data-open="true"/g)?.length, 1);
    assert.equal(html.match(/data-start-scene=""/g)?.length, 1);
    assert.doesNotMatch(html, /Empty organization society/);
    assert.doesNotMatch(html, /Pre-staged/);
    const openMatch = html.match(/data-open="true"[\s\S]*?<\/article>/);
    assert.ok(openMatch, `${kind} open row rendered`);
    assert.doesNotMatch(openMatch[0], /Empty map/);
    assert.doesNotMatch(openMatch[0], /\bplaces\b/);
  }
});

test("every row's closed count, badge, and copy match its real launched design across all 36 choices", (t) => {
  stubLocation(t);
  const items = buildNewSimItems(workspace());
  assert.equal(items.length, 36);

  for (const item of items) {
    const openCounts = formatKindCounts(item.kind, item.design);
    assert.equal(item.countLabel, openCounts.shortCount, `${item.choiceId} closed count must match open count`);
    assert.doesNotMatch(item.question, /\bHow do 1 (person|team|resident)\b/, item.choiceId);
    if (item.design.people.length > 0) {
      assert.notEqual(item.badge, "Blank", `${item.choiceId} has ${item.design.people.length} people and must not wear Blank badge`);
      assert.notEqual(item.placeLabel, "Start blank", `${item.choiceId} is populated and must not say Start blank`);
    }
  }

  const metropolis = items.find((i) => i.choiceId === "metropolis");
  assert.ok(metropolis && metropolis.design.people.length > 0);
  assert.equal(metropolis.countLabel, `${metropolis.design.people.length} residents`);

  const mind = items.find((i) => i.choiceId === "mind");
  assert.ok(mind && mind.design.people.length > 0);
  assert.equal(mind.countLabel, formatKindCounts("society", mind.design).shortCount);
  assert.equal(mind.question, "How does Unit 7 decide what to say?");

  const starterOrg = items.find((i) => i.choiceId === "empty-organization");
  assert.ok(starterOrg);
  assert.equal(starterOrg.name, "Starter organization");
  assert.ok(starterOrg.design.people.length >= 3);
  assert.equal(starterOrg.countLabel, `${starterOrg.design.people.length} people`);
});

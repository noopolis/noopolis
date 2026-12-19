import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { registryWorld, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import type { ViewState } from "../shared/index.ts";
import { galleryOrder, ProjectGallery } from "./ProjectGallery.tsx";

const ui: ViewState = { page: "home", start: "projects", starterType: "society", memories: new Map(), focus: "" };

test("My projects lists every saved project as a card that opens or deletes it, the open one first", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/") });
  t.onTestFinished(() => { if (original) Object.defineProperty(globalThis, "location", original); else Reflect.deleteProperty(globalThis, "location"); });
  const pick = registryWorld("society/scene-covid-couple"), mine = { ...registryWorld("society/new-york-times-square"), id: "mine", name: "My street" };
  const data: LibraryWorkspace = { ...emptyWorkspace(), societies: [pick, mine], active: pick.id, favourites: [], libraries: [], savedAgents: [] };
  assert.deepEqual(galleryOrder(data).map((s) => s.id), [pick.id, "mine"]);
  const html = renderToStaticMarkup(createElement(ProjectGallery, { data, ui }));
  assert.match(html, /All simulations/);
  assert.match(html, /2 projects/);
  for (const project of [pick, mine]) {
    assert.ok(html.includes('data-action="open-society" data-id="' + project.id + '"'), project.name + " opens");
    assert.ok(html.includes('data-action="delete-project" data-id="' + project.id + '"'), project.name + " deletes");
  }
  // Only a pick has a cover picture; a project of your own shows its kind, so no image is ever missing.
  assert.match(html, /covers\/society-scene-covid-couple\.avif/);
  assert.equal(html.match(/<img /g)?.length, 1);
  assert.match(html, /aria-current="true"[^>]*aria-label="Open Covid 2020 couple/);
  for (const action of ['data-action="starter" data-id="society"', 'data-action="import"', 'data-action="starter" data-id="welcome"'])
    assert.ok(html.includes(action), action);
  const empty = renderToStaticMarkup(createElement(ProjectGallery, { data: { ...data, societies: [] }, ui }));
  assert.match(empty, /No saved projects yet/);
});

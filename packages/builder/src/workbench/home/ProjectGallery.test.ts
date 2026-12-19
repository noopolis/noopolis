import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { registryWorld, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import type { ViewState } from "../shared/index.ts";
import { galleryOrder } from "./project-cards.tsx";
import { ProjectGallery } from "./ProjectGallery.tsx";

const ui: ViewState = { page: "home", start: "projects", starterType: "society", memories: new Map(), focus: "" };

test("All simulations lists every saved project as a card that opens or deletes it, the open one first, then our picks", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/") });
  t.onTestFinished(() => { if (original) Object.defineProperty(globalThis, "location", original); else Reflect.deleteProperty(globalThis, "location"); });
  const pick = registryWorld("society/scene-covid-couple"), mine = { ...registryWorld("society/new-york-times-square"), id: "mine", name: "My street" };
  const data: LibraryWorkspace = { ...emptyWorkspace(), societies: [pick, mine], active: pick.id, favourites: [], libraries: [], savedAgents: [] };
  assert.deepEqual(galleryOrder(data).map((s) => s.id), [pick.id, "mine"]);
  const html = renderToStaticMarkup(createElement(ProjectGallery, { data, ui }));
  assert.match(html, /All simulations/);
  for (const project of [pick, mine]) {
    assert.ok(html.includes('data-action="open-society" data-id="' + project.id + '"'), project.name + " opens");
    assert.ok(html.includes('data-action="delete-project" data-id="' + project.id + '"'), project.name + " deletes");
  }
  // A pick has its cover picture; a project of your own shows the picture of its kind, so no image is ever missing.
  assert.match(html, /covers\/society-scene-covid-couple\.avif/);
  assert.match(html, /<span class="v33h-art" data-art="society"/);
  assert.equal(html.match(/data-action="start-template"/g)?.length, 4, "our picks follow the saved projects");
  assert.match(html, /aria-label="Open Covid 2020 couple, Almagro" aria-current="true"/);
  for (const action of ['data-action="import"', 'data-action="starter" data-id="welcome"', 'id="saved-search"'])
    assert.ok(html.includes(action), action);
  const empty = renderToStaticMarkup(createElement(ProjectGallery, { data: { ...data, societies: [] }, ui }));
  assert.match(empty, /No saved projects yet/);
});

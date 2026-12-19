import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { registryWorld, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import type { ViewState } from "../shared/index.ts";
import { designWorkspace } from "./home-fixtures-test-support.ts";
import { galleryOrder } from "./project-cards.tsx";
import { ProjectGallery } from "./ProjectGallery.tsx";

const ui: ViewState = { page: "home", start: "projects", starterType: "society", memories: new Map(), focus: "" };
const withLocation = (t: { onTestFinished: (done: () => void) => void }): void => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/") });
  t.onTestFinished(() => { if (original) Object.defineProperty(globalThis, "location", original); else Reflect.deleteProperty(globalThis, "location"); });
};

test("All simulations lists only the saved projects, the open one first, with our picks under their own heading", (t) => {
  withLocation(t);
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
  // The saved list holds the saved projects and nothing else; our picks follow under their own heading.
  const [saved = "", picks = ""] = html.split('<h2 id="v33h-library-picks" class="v33h-h2">Our picks</h2>');
  assert.equal(saved.match(/class="v33h-saved"/g)?.length, 2);
  assert.doesNotMatch(saved, /start-template/);
  assert.equal(picks.match(/data-action="start-template"/g)?.length, 4);
  assert.doesNotMatch(picks, /open-society|delete-project/);
  assert.match(html, /aria-label="Open Covid 2020 couple, Almagro" aria-current="true"/);
  for (const action of ['data-action="import"', 'data-action="starter" data-id="welcome"', 'id="saved-search"'])
    assert.ok(html.includes(action), action);
  assert.doesNotMatch(html, /reopen-folder/);
  // Nothing saved: no saved list and no search, a line saying so, our picks still under their heading.
  const empty = renderToStaticMarkup(createElement(ProjectGallery, { data: { ...data, societies: [] }, ui }));
  assert.match(empty, /No saved projects yet/);
  assert.doesNotMatch(empty, /v33h-saved|saved-search|aria-labelledby="v33h-library-title"><li/);
  assert.equal(empty.match(/data-action="start-template"/g)?.length, 4);
  // A folder project this tab closed comes back through Reopen folder; an open folder offers no reopen.
  const folder = { key: "folder-a", society: mine };
  const dismissed = renderToStaticMarkup(createElement(ProjectGallery, { data: { ...data, dismissedFolders: { [folder.key]: mine.id } }, ui: { ...ui, folder } }));
  assert.match(dismissed, /data-action="reopen-folder"[^>]*>Reopen folder project/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(ProjectGallery, { data, ui: { ...ui, folder } })), /reopen-folder/);
});

test("a saved project's picture follows its data, never its name", (t) => {
  withLocation(t);
  const art = (projects: LibraryWorkspace["societies"]): (string | undefined)[] =>
    [...renderToStaticMarkup(createElement(ProjectGallery, { data: { ...emptyWorkspace(), societies: projects, favourites: [], libraries: [], savedAgents: [] }, ui }))
      .matchAll(/<li class="v33h-saved">[\s\S]*?data-art="(\w+)"/g)].map((match) => match[1]);
  const designed = designWorkspace().societies;
  // Morning events is a dated run, so it shows the household; Canal Hardware is a team, so it shows the studio.
  // The board's City Hall and office lobby are keyed by its card titles, which no project field carries.
  assert.deepEqual(art(designed), ["society", "team", "study", "study", "organization", "team"]);
  assert.deepEqual(art(designed.map((project, i) => ({ ...project, name: ["Morning events", "Canal Hardware", "City Hall"][i % 3]! }))), art(designed));
});

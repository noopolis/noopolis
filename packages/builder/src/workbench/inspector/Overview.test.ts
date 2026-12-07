import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import type { Society, Team } from "@noopolis/model";
import { Overview } from "./Overview.tsx";

function baseSociety(teams: Team[], extra: Partial<Society> = {}): Society {
  return {
    id: "athens",
    name: "Classical Athens (400 BC)",
    description: "Polis",
    projectType: "society",
    teams,
    people: [],
    relations: [],
    ...extra,
  };
}

test("Overview hides empty Moltnet Distribution and newsroom bulletin on city Organization places", () => {
  const parthenon: Team = {
    id: "parthenon",
    parentId: "athens",
    name: "Parthenon",
    groupType: "Organization",
    description: "Temple of Athena Parthenos",
    color: "#c89b3c",
    mode: "peer",
    dynamics: "",
  };
  const society = baseSociety([parthenon]);

  const placeHtml = renderToStaticMarkup(createElement(Overview, { s: society, n: parthenon, folder: null }));
  assert.doesNotMatch(placeHtml, /No Moltnet rooms are declared here/);
  assert.doesNotMatch(placeHtml, /Explore the newsroom bulletin/);

  const rootHtml = renderToStaticMarkup(createElement(Overview, { s: society, n: society, folder: null }));
  assert.doesNotMatch(rootHtml, /No Moltnet rooms are declared here/);
  assert.doesNotMatch(rootHtml, /Explore the newsroom bulletin/);
});

test("Overview shows Distribution and newsroom bulletin when public or press Moltnet rooms are declared", () => {
  const newsroom: Team = {
    id: "desk",
    parentId: "newsroom",
    name: "City Desk",
    groupType: "Organization",
    description: "City desk",
    color: "#3d5e87",
    mode: "peer",
    dynamics: "",
    buildingUse: "press",
    networks: [
      {
        id: "press",
        provider: "moltnet",
        rooms: [{ id: "bulletin", visibility: "public" }],
      },
    ],
  };
  const society = baseSociety([newsroom], { id: "newsroom", name: "Daily Newsroom", projectType: "organization" });

  const prevLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { value: { href: "http://localhost/" }, configurable: true });
  try {
    const html = renderToStaticMarkup(createElement(Overview, { s: society, n: newsroom, folder: null }));
    assert.match(html, /#bulletin/);
    assert.match(html, /Explore the newsroom bulletin/);
  } finally {
    if (prevLocation) Object.defineProperty(globalThis, "location", prevLocation);
    else delete (globalThis as { location?: unknown }).location;
  }
});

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

test("Overview hides an empty Moltnet Distribution on city Organization places", () => {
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

  const rootHtml = renderToStaticMarkup(createElement(Overview, { s: society, n: society, folder: null }));
  assert.doesNotMatch(rootHtml, /No Moltnet rooms are declared here/);
});

test("Overview shows Distribution with no special page link when public Moltnet rooms are declared", () => {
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

  const html = renderToStaticMarkup(createElement(Overview, { s: society, n: newsroom, folder: null }));
  assert.match(html, /#bulletin/);
  assert.doesNotMatch(html, /bulletin\/|Explore the newsroom bulletin/);
});

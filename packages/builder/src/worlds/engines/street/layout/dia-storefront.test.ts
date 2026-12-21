import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { loadStreetData, streetContext } from "./street-paths-context.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { findStorefrontEdge, isDiaStorefront } from "./dia-storefront.ts";

test("isDiaStorefront scopes the bespoke frontage to Almagro grocery dia-market only", () => {
  assert.equal(isDiaStorefront("buenos-aires-almagro", { id: "dia-market", use: "grocery" }), true);
  assert.equal(isDiaStorefront("buenos-aires-almagro", { id: "dia-market", use: "market" }), false);
  assert.equal(isDiaStorefront("buenos-aires-almagro", { id: "carrefour-diaz-velez", use: "grocery" }), false);
  assert.equal(isDiaStorefront("amsterdam", { id: "dia-market", use: "grocery" }), false);
});

test("Covid 2020 couple dia-market renders street-facing red-and-white Día% frontage aligned to its path", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const layout = cityMapLayout(project)!;
  const placed = layout.placed.find((p) => p.site.place.id === "dia-market");
  assert.ok(placed && placed.site.building, "dia-market is placed on a real building");
  assert.equal(placed.site.place.use, "grocery");

  const edge = findStorefrontEdge(placed.site.building, placed.face.at, placed.face.normal);
  assert.ok(edge, "street-facing storefront edge found");
  // Viewer-right vector u must equal [nz, -nx] so DIA% lettering reads left-to-right from the street.
  assert.ok(Math.abs(edge.u[0] - edge.n[1]) < 1e-4 && Math.abs(edge.u[1] + edge.n[0]) < 1e-4, "lettering reads left-to-right");

  const scene = cityMapScene(project, false, false);
  const diaFaces = scene.mesh.faces.filter((f) => f.owner === "dia-market");
  const redFaces = diaFaces.filter(({ paint: { rgb: [r, g, b] } }) => r > 0.55 && g < 0.25 && b < 0.25);
  const whiteFaces = diaFaces.filter(({ paint: { rgb: [r, g, b] } }) => r > 0.72 && g > 0.70 && b > 0.65);
  assert.ok(redFaces.length >= 6, `expected red DIA fascia & accents, got ${redFaces.length}`);
  assert.ok(whiteFaces.length >= 40, `expected white fascia trim & raised DIA% lettering, got ${whiteFaces.length}`);

  // Walk paths from neighbours to dia-market stay connected.
  for (const homeId of ["home-mara-julian", "home-sosa", "home-nico"]) {
    const origin = layout.placed.find((p) => p.site.place.id === homeId)!;
    const route = layout.streetPaths.walk.paths(origin.entrance)?.to(placed.entrance);
    assert.ok(route && route.length > 0, `walk path from ${homeId} to dia-market preserved`);
  }
});

test("full Almagro society preserves its dia-market market configuration", async () => {
  const project = validateSociety(registryDocument("society/buenos-aires-almagro"));
  await loadStreetData(project);
  const { city } = streetContext(project)()!;
  const dia = city.places.get("dia-market");
  assert.ok(dia, "full Almagro dia-market exists");
  assert.equal(dia.building.use, "market");
});

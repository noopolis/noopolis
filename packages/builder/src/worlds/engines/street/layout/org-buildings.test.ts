// Verifies that every organization and team preset binds to its named real building on its real city map,
// sits on its real street with neighbouring blocks, and lays out its designed interior room program.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { homeTypology } from "./city-map-homes.ts";
import { footprintGrid } from "../../../shared/layout/index.ts";
import { eaveOf } from "./city-map-places.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { cityById } from "./city-registry.ts";
import { pressShiftProject } from "../../../../simulation/catalog/press-shift-test-support.ts";

interface OrgExpectation {
  readonly ref: string;
  readonly city: string;
  readonly placeId: string;
  readonly buildingName: string;
  readonly expectedRooms: readonly string[];
  readonly expectedFixtures: readonly string[];
  // The project, when it is not a registry entry.
  readonly project?: () => Society;
}

const ORG_CASES: readonly OrgExpectation[] = [
  {
    ref: "organization/amsterdam-assembly",
    city: "amsterdam",
    placeId: "amsterdam-assembly",
    buildingName: "Nationale Opera en Ballet",
    expectedRooms: ["Amstelfoyer", "Raadzaal (Council Chamber)", "Committee Room Amstel", "Press Gallery"],
    expectedFixtures: ["Amstelfoyer", "Public Hearing Circle", "Public Lectern"],
  },
  {
    ref: "organization/clank-and-slop",
    city: "berlin",
    placeId: "clank-and-slop",
    buildingName: "Pressehaus",
    expectedRooms: ["Pressecafe", "Editorial Desk (Redaktion)", "Konferenzraum (Editorial Conference)", "Pressearchiv (Morgue)"],
    expectedFixtures: ["Pressecafe", "Redaktionssaal (Newsroom)", "Satz & Umbruch (Layout)"],
  },
  {
    ref: "organization/product-studio",
    city: "florence",
    placeId: "product-studio",
    buildingName: "Palazzo Strozzi",
    expectedRooms: ["Androne Entrance", "Development Studio", "Critique Gallery", "Research Library"],
    expectedFixtures: ["Cortile di Palazzo Strozzi", "Piano Nobile Studios", "Upper Atelier & Library"],
  },
  {
    ref: "organization/local-newsroom",
    city: "paris",
    placeId: "local-newsroom",
    buildingName: "Groupe Le Monde",
    expectedRooms: ["Parvis Press Lobby", "La Redaction (News Desk)", "Fact-Check Desk", "Editorial Conference Bridge"],
    expectedFixtures: ["Parvis & Reception", "La Redaction (News Desk)", "Editorial Bridge & Terrace"],
  },
  {
    ref: "press-shift (test design)",
    project: pressShiftProject,
    city: "amsterdam",
    placeId: "desk",
    buildingName: "NRC-gebouw",
    expectedRooms: ["Rokin Press Lobby", "Morning Copy Desk", "Editorial Conference", "Newsroom Library"],
    expectedFixtures: ["Het Groene Paleis Foyer", "Morning Copy Desk", "Newsroom Archive"],
  },
];

const WORK_TEAM_CASES: readonly OrgExpectation[] = [
  {
    ref: "team/development",
    city: "florence",
    placeId: "development",
    buildingName: "Palazzo Strozzi",
    expectedRooms: ["Androne Entrance", "Development Studio", "Critique Gallery"],
    expectedFixtures: ["Cortile di Palazzo Strozzi", "Piano Nobile Studios"],
  },
  {
    ref: "team/design-research",
    city: "florence",
    placeId: "design-research",
    buildingName: "Palazzo Strozzi",
    expectedRooms: ["Androne Entrance", "Design Research Atelier", "Critique Gallery"],
    expectedFixtures: ["Cortile di Palazzo Strozzi", "Piano Nobile Studios"],
  },
  {
    ref: "team/news-desk",
    city: "paris",
    placeId: "news-desk",
    buildingName: "Groupe Le Monde",
    expectedRooms: ["Parvis Press Lobby", "La Redaction (News Desk)", "Editorial Conference Bridge"],
    expectedFixtures: ["Parvis & Reception", "La Redaction (News Desk)"],
  },
  {
    ref: "team/field-reporting",
    city: "paris",
    placeId: "field-reporting",
    buildingName: "Groupe Le Monde",
    expectedRooms: ["Parvis Press Lobby", "Desk Terrain (Field Reporting)", "Editorial Conference Bridge"],
    expectedFixtures: ["Parvis & Reception", "La Redaction (News Desk)"],
  },
];

interface HouseholdExpectation {
  readonly ref: string;
  readonly city: string;
  readonly placeId: string;
  readonly addressPattern: RegExp;
  readonly typology: string;
  readonly expectedRooms: readonly string[];
}

const HOUSEHOLD_CASES: readonly HouseholdExpectation[] = [
  {
    ref: "team/quill-household",
    city: "amsterdam",
    placeId: "quill-household",
    addressPattern: /Keizersgracht 26/,
    typology: "canal",
    expectedRooms: ["Front room", "Back room", "Kitchen", "Attic"],
  },
  {
    ref: "team/moss-household",
    city: "florence",
    placeId: "moss-household",
    addressPattern: /Via Maggio 22/,
    typology: "palazzo",
    expectedRooms: ["Androne", "Salone", "Studiolo", "Cucina"],
  },
  {
    ref: "team/lumen-household",
    city: "berlin",
    placeId: "lumen-household",
    addressPattern: /Oranienburger Straße 42/,
    typology: "gruenderzeit-altbau",
    expectedRooms: ["Salon", "Berliner Zimmer", "Bad", "Küche", "Dachboden"],
  },
];

test("every organization and work team binds to its named real landmark with its designed interior program", () => {
  for (const spec of [...ORG_CASES, ...WORK_TEAM_CASES]) {
    const project = spec.project?.() ?? registryDocument(spec.ref);
    const layout = cityMapLayout(project);
    assert.equal(layout.map.city, spec.city, `${spec.ref} runs on ${spec.city}`);

    const site = layout.sites.get(spec.placeId);
    assert.ok(site?.building, `${spec.ref} binds place ${spec.placeId} to a real building`);
    assert.equal(site.building.name, spec.buildingName, `${spec.ref} binds to ${spec.buildingName}`);
    assert.ok(mapLandmark(layout.map, site.building), `${spec.buildingName} has a bespoke landmark builder`);

    const scene = cityMapScene(project, false, false);
    assert.ok(scene.frame, `${spec.ref} sets a tight street neighbourhood frame around its building`);
    const building = scene.buildings.get(spec.placeId);
    assert.ok(building?.frame, `${spec.ref} exposes a real footprint plan frame`);

    // Check neighbouring real buildings exist around the bound landmark on its street.
    const neighbours = layout.map
      .buildingsNear(site.building.centre[0], site.building.centre[1], 45)
      .filter((other) => !other.hidden && other.partOf === undefined && other.index !== site.building!.index);
    assert.ok(neighbours.length >= 2, `${spec.ref} sits on a real street with neighbours (${neighbours.length})`);

    // Check interior room program and fixtures.
    const roomNames = building.plan.floors.flat().map((r) => r.name);
    for (const want of spec.expectedRooms) {
      assert.ok(roomNames.includes(want), `${spec.ref} interior includes room "${want}" (got: ${roomNames.join(", ")})`);
    }
    const fixtureLabels = (building.frame.fixtures ?? []).flatMap((f) => f.labels.map((l) => l.name));
    for (const want of spec.expectedFixtures) {
      assert.ok(fixtureLabels.includes(want), `${spec.ref} fixtures include "${want}" (got: ${fixtureLabels.join(", ")})`);
    }

    // Every member of the preset is seated inside the building's rooms.
    const seatedIds = new Set(building.plan.floors.flat().flatMap((r) => r.people.map((p) => p.id)));
    for (const person of building.members) {
      assert.ok(seatedIds.has(person.id), `${spec.ref} seats ${person.id} inside ${spec.buildingName}`);
    }
  }
});

test("press-shift binds its print works directly across Nes from NRC-gebouw on the Amsterdam map", () => {
  const project = pressShiftProject();
  const layout = cityMapLayout(project);
  const desk = layout.sites.get("desk")?.building;
  const press = layout.sites.get("press")?.building;
  assert.ok(desk && press, "both desk and press bind to real Amsterdam buildings");
  assert.equal(desk.name, "NRC-gebouw");
  assert.notEqual(desk.index, press.index);
  const distanceUnits = Math.hypot(desk.centre[0] - press.centre[0], desk.centre[1] - press.centre[1]);
  assert.ok(distanceUnits > 8 && distanceUnits < 45, `print works sits across the street (${distanceUnits.toFixed(1)} units)`);
});

test("every household team binds to its real city address and authentic local housing typology", () => {
  for (const spec of HOUSEHOLD_CASES) {
    const project = registryDocument(spec.ref);
    const rootTeam = project.teams.find((t) => t.id === spec.placeId);
    assert.match(rootTeam?.description ?? "", spec.addressPattern, `${spec.ref} records its real street address`);

    const layout = cityMapLayout(project);
    assert.equal(layout.map.city, spec.city, `${spec.ref} runs on ${spec.city}`);
    const site = layout.sites.get(spec.placeId);
    assert.ok(site?.building, `${spec.ref} binds to a real house on ${spec.city}`);

    const city = cityById(spec.city);
    const b = site.building;
    const grid = footprintGrid({
      rings: b.rings,
      door: b.rings[0]![0]!,
      base: 0.34,
      eave: eaveOf(b, spec.city),
      kind: "house",
      scale: RESIDENT_SCALE,
    });
    const typ = homeTypology(city, b, grid);
    assert.equal(typ?.id, spec.typology, `${spec.ref} uses ${spec.typology} typology`);

    const scene = cityMapScene(project, false, false);
    assert.ok(scene.frame, `${spec.ref} frames its real home and street neighbours`);
    const building = scene.buildings.get(spec.placeId);
    assert.ok(building?.frame, `${spec.ref} exposes a real home footprint plan`);
    const roomNames = building.plan.floors.flat().map((r) => r.name);
    for (const want of spec.expectedRooms) {
      assert.ok(roomNames.includes(want), `${spec.ref} home includes room "${want}" (got: ${roomNames.join(", ")})`);
    }
    const neighbours = layout.map
      .buildingsNear(b.centre[0], b.centre[1], 30)
      .filter((other) => !other.hidden && other.partOf === undefined && other.index !== b.index);
    assert.ok(neighbours.length >= 4, `${spec.ref} sits on a real street with neighbours (${neighbours.length})`);
  }
});

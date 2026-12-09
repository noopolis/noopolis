import assert from "node:assert/strict";
import { test } from "vitest";
import { BUILDING_USES, placePurpose, teamFields, validateSociety } from "@noopolis/model";
import { blankProject } from "../../../../simulation/catalog/index.ts";
import { DIRECT_BUILDING_KINDS, placeCityBuilding } from "../../../../simulation/world/index.ts";
import { streetMesh } from "./city-blocks.ts";
import { streetLettering } from "../three/street-drawing.ts";
import { interiorMesh } from "../../../shared/layout/city-interiors.ts";
import { cityLayout, floorPlan } from "../../../shared/layout/city-layout.ts";
import {
  EVERYDAY_VENUE_USES,
  isVisitorVenueUse,
  VENUE_EXTERIOR_STYLES,
  VENUE_SIGN_FINISHES,
  venueFloorColor,
  venueRoomSpec,
} from "../../../shared/layout/city-venues.ts";
import type { InteriorPlace } from "../../../shared/layout/interior-types.ts";

test("everyday city venues declare building uses, open hours, signage, exterior styles and room specs", () => {
  for (const use of EVERYDAY_VENUE_USES) {
    assert.ok(Object.hasOwn(BUILDING_USES, use), "missing BUILDING_USES entry for " + use);
    assert.ok(isVisitorVenueUse(use));
    const spec = venueRoomSpec(use);
    assert.ok(spec, "missing room spec for " + use);
    assert.ok(VENUE_SIGN_FINISHES[use], "missing sign finish for " + use);
    assert.ok(VENUE_EXTERIOR_STYLES[use], "missing exterior style for " + use);
    assert.ok(venueFloorColor(spec[0]), "missing floor color for " + use);
    const purpose = placePurpose({ use });
    assert.ok(purpose.needs.length > 0 && purpose.hours.length === 2);
  }
});

test("every everyday venue generates interior furnishings, staff seats, facade details and roof signage", () => {
  const project = blankProject("Venue town");
  for (const use of EVERYDAY_VENUE_USES) {
    const id = "venue-" + use;
    project.teams.push({
      ...teamFields(id, use.toUpperCase() + " Spot", null, "coral"),
      groupType: "Organization",
      mapSymbol: "office",
      buildingUse: use,
    });
    project.people.push({
      id: "staff-" + use,
      name: "Staff " + use,
      role: "Staff",
      teamIds: [id],
      story: "",
      goal: "",
      instructions: "",
      runtime: "openclaw",
      tools: [],
      traits: [],
    });
  }
  validateSociety(project);
  const layout = cityLayout(project);
  const mesh = streetMesh(layout, streetLettering);
  assert.ok(mesh.faces.length > 0);

  for (const use of EVERYDAY_VENUE_USES) {
    const place = layout.places.get("venue-" + use);
    assert.ok(place, "missing laid-out place for " + use);
    const plan = floorPlan(place, []);
    assert.equal(plan.rooms.length, 2);
    assert.equal(plan.rooms[0]?.type, use);

    const interior = interiorMesh(place as unknown as InteriorPlace, 0);
    assert.ok(interior.mesh.faces.length > 20, "expected interior geometry for " + use);
    assert.equal(interior.seats.length, 1, "expected staff seat for " + use);
  }
});

test("direct Edit mode placement adds every building kind into the focused district", () => {
  let project = blankProject("Direct town");
  project.teams.push({ ...teamFields("harbor", "Harbor Ward", null, "blue"), groupType: "Circle" });
  project.teams.push({ ...teamFields("home-1", "Harbor Home", "harbor", "gold"), groupType: "Household", mapSymbol: "house" });

  for (const kind of DIRECT_BUILDING_KINDS) {
    const result = placeCityBuilding(project, kind, "harbor");
    validateSociety(result.project);
    project = result.project;
    assert.equal(result.districtName, "Harbor Ward");
    const layout = cityLayout(project);
    const placed = layout.places.get(result.placedId);
    assert.ok(placed, "placed building should exist in city layout: " + kind);
    assert.equal(placed.district, "harbor");
  }
});

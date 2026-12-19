import assert from "node:assert/strict";
import { test } from "vitest";
import { blankProject, organizationStart, registryDocument, startSimulation } from "../../simulation/catalog/index.ts";
import { startOfferKind } from "./start-offer.ts";

test("classifies real cities, Metropolis, Empty town, Robot mind, and focused scenes for optional start offers", () => {
  assert.equal(startOfferKind(registryDocument("society/amsterdam")), "city");
  assert.equal(startOfferKind(blankProject("Empty Amsterdam", "society", "amsterdam")), "city");
  assert.equal(startOfferKind(startSimulation("Metropolis", "society", "metropolis")), "metropolis");
  assert.equal(startOfferKind(blankProject("Empty town", "society", "")), "empty-town");
  assert.equal(startOfferKind(blankProject("Robot mind", "society", "mind")), "robot-mind");
  assert.equal(startOfferKind(registryDocument("society/scene-brewed-awakening")), "none");
  assert.equal(startOfferKind(blankProject("Studio", "organization", organizationStart)), "none");
  assert.equal(startOfferKind(blankProject("Squad", "team")), "none");
});

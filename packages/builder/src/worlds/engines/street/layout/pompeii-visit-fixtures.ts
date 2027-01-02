import { matchPlodCivicSpec, openReconstructedCivicFixtures, plodCivicFixtures } from "./pompeii-civic-plod-plans.ts";
import { domusCutawayOverrides, pompeiiStreetDoor, withPompeiiDomusVisits } from "./pompeii-house-cutaway.ts";
import { sanctuaryVisitFixtures } from "./pompeii-sacred-district-interiors.ts";
import { pompeiiOpenLotFixtures, pompeiiReconstructedWorkshopFixtures, pompeiiWallTowerFixtures } from "./pompeii-towers-lots-interiors.ts";

const fixtures = {
  domusCutawayOverrides, pompeiiStreetDoor, withPompeiiDomusVisits,
  matchPlodCivicSpec, openReconstructedCivicFixtures, plodCivicFixtures, sanctuaryVisitFixtures,
  pompeiiOpenLotFixtures, pompeiiReconstructedWorkshopFixtures, pompeiiWallTowerFixtures,
};

export const pompeiiVisitFixtures = () => fixtures;

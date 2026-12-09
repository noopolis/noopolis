// The worlds feature's DOM-free public surface. Code outside worlds/ imports only this file and ../manifest.ts.
export type * from "../core/world-engine.ts";
export { dressingOf, plainDressing, transportKindOf, transportName, word } from "../core/dressing.ts";
export { runWorldContractTests, type WorldContractFixture, type WorldContractReport } from "../core/world-contract.ts";
export { buildingLayout } from "../shared/layout/building-layout.ts";
export { buildingLocator, indoorWalkLength } from "../shared/layout/live-anchors.ts";
export { cityLayout, householdRole } from "../shared/layout/city-layout.ts";
export { PEDESTRIAN_SHAPE_OFFSET } from "../shared/layout/walker-markers.ts";
export { indoorTripFraction, streetClearancePath } from "../shared/layout/street-clearance-path.ts";
export { anchorLiftTiming, tripIndoorFractions } from "../shared/layout/vertical-links.ts";
export { ferryPiers, walkReach } from "../shared/layout/walk-reach.ts";
export { createPlaceIndex } from "../engines/street/layout/street-place-index.ts";
export { bakedPopulationPlaces, type BakedPopulationPlace } from "../engines/street/layout/city-map-population.ts";
export { installStreetNavigation } from "../engines/street/layout/street-navigation.ts";
export { installStreetService } from "../engines/street/layout/street-service.ts";
export { installTransitServices } from "../engines/street/layout/street-transit-service.ts";
export { vehicleDescription, vehicleDisplay, vehicleNames } from "../engines/street/layout/vehicle-inspection.ts";
export { citySummaryInfo, type CitySummaryInfo, type CityTransitLine } from "../engines/street/layout/city-summary.ts";
export { RESIDENT_SCALE } from "../engines/street/layout/city-map-levels.ts";
export { cityMapScene } from "../engines/street/layout/city-map-scene.ts";
export { resolveCityTransit, type ResolvedTransitNetwork } from "../engines/street/layout/city-transit-hubs.ts";
export { auditCityCycleRides, CYCLE_SURFACES, type CycleSurface, type RiddenStretch } from "../engines/street/layout/city-cycle-audit.ts";
export { cityMapLayout } from "../engines/street/layout/city-map-layout.ts";
export { sceneCamera } from "../shared/layout/scene-camera.ts";
export * from "./services.ts";
export { skins } from "../core/skins.ts";
export { qualityChoice, qualityChoices, qualityProfiles, setQualityChoice, type QualityChoice, type QualityProfile, type QualityTier } from "../core/quality.ts";
export {
  isRenderLook,
  LOOK_EVENT,
  LOOK_STORAGE_KEY,
  lookChoices,
  onLookChange,
  pinLook,
  pinnedLook,
  renderLook,
  setRenderLook,
  type LookOption,
  type RenderLook,
} from "../core/look.ts";
export {
  DEFAULT_PREFERENCES,
  effectiveCameraTransition,
  onPreferencesChange,
  PREFERENCES_EVENT,
  PREFERENCES_STORAGE_KEY,
  prefersReducedMotion,
  readPreferences,
  resetPreferences,
  setPreferenceStorage,
  updatePreferences,
  type CameraTransition,
  type PreferenceStorage,
  type UserPreferences,
} from "../core/preferences.ts";
export { worldPreview, type PreviewPose, type PreviewShape, type PreviewTone, type WorldPreviewDrawing } from "./preview.ts";
export { behaviors } from "../core/behaviors.ts";
export { populations } from "../core/populations.ts";
export { blueprints, layouts } from "../core/layouts.ts";
export * from "../core/live-flows.ts";
export * from "../core/live-frame.ts";
export * from "../shared/layout/agent-pose.ts";
export * from "../core/live-sentiment.ts";
export { finishSteps, inOneStep, type Steps, type WorkSteps } from "../core/steps.ts";

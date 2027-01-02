// The worlds feature's DOM-free public surface. Code outside worlds/ imports only this file and ../manifest.ts.
export type {
  EngineId, LiveFrame, WorldCamera, WorldDebug, WorldFacts, WorldPose, WorldProbe, WorldVec, MountSteps, PlaceChoice, WorldActions, WorldDressing, WorldEngine, WorldInspect, WorldLinkMarks, WorldMount, WorldPoint, WorldUi, WorldView,
} from "../core/index.ts";
export { WORLD_FIRST_VIEW_READY_EVENT } from "../core/index.ts";
export { dressingOf, plainDressing, transportKindOf, transportName, word } from "../core/index.ts";
export { runWorldContractTests, type WorldContractFixture, type WorldContractReport } from "../core/index.ts";
export { buildingLayout } from "../shared/layout/index.ts";
export { buildingLocator, indoorWalkLength, streetLocator } from "../shared/layout/index.ts";
export { asideOf, isMindControlled, isMindTyping, noteMindTyping, onMindTyping, noteMindControlled, mindGesture, dishesAt, noteDishLeft, noteDishesCleared, noteThings, thingsAt, noteMindGesture, noteMindHomeAction, mindHomeAction, noteMindSimTime, type MindHomeAction } from "../shared/layout/index.ts";
export { cityLayout, cityPlaces, clearMindHomeSpots, settleMindHomes, householdActivity, householdRole, householdSleep, mindHomeRoom, mindHomeTransition, mindSleepOverride, mindVenueSpot, noteMindHomeSpot, noteMindSleep } from "../shared/layout/index.ts";
export { PEDESTRIAN_SHAPE_OFFSET } from "../shared/layout/index.ts";
export { indoorTripFraction, streetClearancePath } from "../shared/layout/index.ts";
export { anchorLiftTiming, tripIndoorFractions } from "../shared/layout/index.ts";
export { ferryPiers, walkReach } from "../shared/layout/index.ts";
export { createPlaceIndex } from "../engines/street/layout/index.ts";
export { populationAddresses, bakedPopulationPlaces, type BakedPopulationPlace } from "../engines/street/layout/index.ts";
export { installStreetNavigation } from "../engines/street/layout/index.ts";
export { installStreetService } from "../engines/street/layout/index.ts";
export { installTransitServices } from "../engines/street/layout/index.ts";
export { vehicleDescription, vehicleDisplay, vehicleNames } from "../engines/street/layout/index.ts";
export { calendarPlace, citySummaryInfo, type CitySummaryInfo, type CityTransitLine } from "../engines/street/layout/index.ts";
export { RESIDENT_SCALE } from "../engines/street/layout/index.ts";
export { bakeOpeningCityDetails, cityMapScene, cityOpeningGeometry, joinOpeningDetails, openingDetailViewport } from "../engines/street/layout/index.ts";
export { resolveCityTransit, type ResolvedTransitNetwork } from "../engines/street/layout/index.ts";
export { auditCityCycleRides, CYCLE_SURFACES, type CycleSurface, type RiddenStretch } from "../engines/street/layout/index.ts";
export { cityMapLayout, mapSight } from "../engines/street/layout/index.ts";
export { buildingDetail, buildingDistance, buildingLabel, freeMapBuildings, mapBuildingChoice, mapBuildingChoices, onMapLaidOut, placedBuilding, type BuildingChoice, type BuildingWant } from "../engines/street/layout/index.ts";
export { cityLandmarkSites, type CityLandmarkSite } from "../engines/street/layout/index.ts";
export { pompeiiStatueShots } from "../engines/street/layout/index.ts";
export { sceneCamera, type MeshFace } from "../shared/layout/index.ts";
export { cardPicture, phoneActivity, phoneScreen, screenPictureKey, type Picture, type PhoneHold, type PhoneScreen, type PhoneView } from "../shared/layout/index.ts";
export * from "./services.ts";
export { startAreas } from "./start-areas.ts";
export { skins } from "../core/index.ts";
export { qualityChoice, qualityChoices, qualityProfiles, setQualityChoice, type QualityChoice, type QualityProfile, type QualityTier } from "../core/index.ts";
export {
  CEL_STORAGE_KEY,
  celShading,
  celShadingFor,
  isRenderLook,
  LOOK_EVENT,
  LOOK_STORAGE_KEY,
  lookChoices,
  onLookChange,
  pinCelShading,
  pinLook,
  pinnedLook,
  renderLook,
  setCelShading,
  setRenderLook,
  setReplayDefaultLook,
  type LookOption,
  type RenderLook,
} from "../core/index.ts";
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
} from "../core/index.ts";
export { worldPlan, type PlanBox, type WorldPlan } from "./plan.ts";
export { worldPreview, type PreviewPose, type PreviewShape, type PreviewTone, type WorldPreviewDrawing } from "./preview.ts";
export { behaviors } from "../core/index.ts";
export { populations } from "../core/index.ts";
export { blueprints, layouts } from "../core/index.ts";
export {
  CYCLE_ROW_STRIDE, normalizeCountsMap, normalizeCrowdSample, normalizeCycleLinks, normalizeFidelity, normalizeFlows, normalizeLinkLoads,
  normalizeSeekState, normalizeWalkLinks, type FlowSample, type LinkLoadSample, type LiveCrowdSample, type LiveFidelity, type LiveSeekState, type ThroughFlow,
} from "../core/index.ts";
export {
  crowdCounts, liveCounts, liveNoise, liveSummary, mix, normalizeLiveFrame, liveWorn, routePoint, routeWaypoint, smooth, type CrowdCounts, type LiveAgent,
  type LiveAgentVitals, type LiveDaylight, type LiveEconomySummary, type LiveWeather, type NormalizedCrowd, type NormalizedFlows,
  type NormalizedLiveFrame, type Vec3,
} from "../core/index.ts";
export { agentPose, type AgentPose, type Anchor, type Located, type PlacePose } from "../shared/layout/index.ts";
export {
  ALL_SENTIMENTS, DEFAULT_BASELINE_MOOD, DEFAULT_MINUTES_PER_TICK, SENTIMENT_BUBBLE_WINDOW_MINUTES, SENTIMENT_META, SENTIMENT_MIN_DWELL_MINUTES,
  SENTIMENT_STRONG_COOLDOWN_MINUTES, createSentimentTracker, deriveFrameSentiments, evaluateSentiment, isAgentSentiment, rainAnnoyanceThreshold,
  type AgentSentiment, type EvaluatedSentiment, type LiveAgentSentiment, type SentimentEventSignals, type SentimentFrameLike, type SentimentMeta,
  type SentimentTracker, type SentimentTrackerInput, type SentimentTrackerOptions, type SentimentVitalsLike,
} from "../core/index.ts";
export { finishSteps, inOneStep, type Steps, type WorkSteps } from "../core/index.ts";

export type { OpeningCityDetail, OpeningDetailPart } from "../engines/street/layout/index.ts";

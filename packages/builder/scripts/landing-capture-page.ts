// The landing capture's page driver: opens a shot's city in the builder at its time and pose, steps the
// simulation one tick at a time and paints the frames between ticks.
import type { Page } from "playwright-core";
import { emptyWorkspace, sceneLayout, type Society, type WeatherReading } from "@noopolis/model";
import { amsterdamSociety, athensSociety, berlinSociety, florenceSociety, newYorkSociety, parisSociety, romeSociety, tokyoSociety } from "../src/simulation/cities/index.ts";
import { loadStreetData, streetSceneModel } from "../src/worlds/contract/index.ts";
import { cityCamera } from "../src/worlds/manifest.ts";
import {
  cameraPath,
  formatClockMinute,
  resolveLandingClocks,
  sampleCameraPath,
  sampleShotFrameClocks,
  type CameraSample,
  type LandingCityId,
  type LandingShot,
} from "./landing-shots.ts";
import { captureSimulationStep, painted } from "./time-driver.ts";
export { captureSimulationStep, readyTick } from "./time-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const CAPTURE_CSS = `
html[data-capture-clean] .topbar,
html[data-capture-clean] .rail,
html[data-capture-clean] .workspace-sidebar,
html[data-capture-clean] .outline-panel,
html[data-capture-clean] .inspector,
html[data-capture-clean] .world-hud,
html[data-capture-clean] .view-dock,
html[data-capture-clean] .stage-tools,
html[data-capture-clean] .stage-bottom,
html[data-capture-clean] .add-wrap,
html[data-capture-clean] .orbit-nodes,
html[data-capture-clean] .orbit-pages,
html[data-capture-clean] .city-minimap,
html[data-capture-clean] .map-dock,
html[data-capture-clean] .gesture-hint,
html[data-capture-clean] .map-credit,
html[data-capture-clean] .load-progress,
html[data-capture-clean] .city-route-warning,
html[data-capture-clean] .street-tooltip,
html[data-capture-clean] .traffic-jump-banner,
html[data-capture-clean] .traffic-legend-card,
html[data-capture-clean] .traffic-hotspots-layer,
html[data-capture-clean] .v33-tools-host,
html[data-capture-clean] .v33-tools-bar,
html[data-capture-clean] .v33-building-bar,
html[data-capture-clean] .v33-dock-panel,
html[data-capture-clean] .v33-build,
html[data-capture-clean] .v33-build-mode,
html[data-capture-clean] .v33-build-shelf,
html[data-capture-clean] .v33-osm-credit,
html[data-capture-clean] .v33-export-anchor,
html[data-capture-clean] .city-director-offer,
html[data-capture-clean] .city-story-card,
html[data-capture-clean] .city-district,
html[data-capture-clean] .city-building,
html[data-capture-clean] .city-landmark,
html[data-capture-clean] .world-builder-drawer,
html[data-capture-clean] .link-sheet,
html[data-capture-clean] #toast,
html[data-capture-clean] #dialog {
  display: none !important;
  visibility: hidden !important;
}
html[data-capture-clean] .live-mount {
  opacity: 0 !important;
  pointer-events: none !important;
}
html[data-capture-clean] .shell,
html[data-capture-clean] .map-panel,
html[data-capture-clean] .map-stage,
html[data-capture-clean] .orbit-pane,
html[data-capture-clean] .orbit-space {
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  overflow: hidden !important;
}
`;

export function societyForCity(city: LandingCityId, shot: LandingShot): Society {
  const builders: Record<LandingCityId, () => Society> = {
    berlin: berlinSociety,
    amsterdam: amsterdamSociety,
    paris: parisSociety,
    florence: florenceSociety,
    rome: romeSociety,
    athens: athensSociety,
    "new-york": newYorkSociety,
    tokyo: tokyoSociety,
  };
  const project = builders[city]();
  const clocks = resolveLandingClocks(shot);
  project.liveSession = {
    ...project.liveSession,
    seed: shot.seed,
    speed: clocks.simulationSpeed,
  };
  project.liveWeather = { ...shot.weather };
  if (shot.bodyLooks) {
    project.bodyLooks = { mix: shot.bodyLooks.mix.map((entry) => ({ ...entry })) };
    const humansOnly = shot.bodyLooks.mix.length > 0 &&
      shot.bodyLooks.mix.every((entry) => entry.look === "person" || entry.look === "people");
    if (humansOnly) {
      for (const person of project.people) {
        if (person.bodyLook && person.bodyLook !== "person") delete person.bodyLook;
      }
    }
  }
  return project;
}

const pageZoomScale = new WeakMap<Page, number>();

// Authored landing keyframes express zoom relative to the full map fit (city.bounds).
// When a city sets a tighter urban-core opening frame (city.frame), scale zoom by the
// ratio of full-map fit to frame fit so capture framing stays independent of opening camera.
export async function captureZoomScale(project: Society, width: number, height: number): Promise<number> {
  await loadStreetData(project);
  const builder = streetSceneModel(sceneLayout(project));
  if (!builder) return 1;
  const scene = builder(project, false, false);
  if (!scene.frame) return 1;
  const basePose = { yaw: 0, tilt: 0, zoom: 1, orbitPan: { x: 0, y: 0 } };
  const fullFit = cityCamera(scene.bounds, scene.height, basePose, width, height).fit;
  const frameFit = cityCamera(scene.frame, scene.height, basePose, width, height).fit;
  return frameFit > 0 ? fullFit / frameFit : 1;
}

export function scaleCaptureZoom(zoom: number, zoomScale: number, captureFov?: number): number {
  return captureFov ? zoom : zoom * zoomScale;
}

export async function applyCameraPose(page: Page, pose: CameraSample, captureFov?: number): Promise<void> {
  const zoomScale = pageZoomScale.get(page) ?? 1;
  await page.evaluate((p) => {
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", {
      detail: {
        cityAnchor: [...p.anchor],
        yaw: p.yaw,
        tilt: p.tilt,
        zoom: p.zoom,
        captureFov: p.captureFov,
        orbitPan: { x: 0, y: 0 },
      },
    }));
  }, { ...pose, zoom: scaleCaptureZoom(pose.zoom, zoomScale, captureFov), captureFov });
}

export async function waitTilesSettled(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0");
  await painted(page);
  await page.waitForFunction(() => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0");
}

export async function prewarmFlightPath(page: Page, shot: LandingShot): Promise<void> {
  const steps = shot.lockedCamera ? 0 : 8;
  const sample = cameraPath(shot.keyframes);
  for (let i = steps; i >= 0; i--) {
    await applyCameraPose(page, sample(steps ? i / steps : 0), shot.captureFov);
    await waitTilesSettled(page);
  }
}

export async function setCleanChrome(page: Page, clean: boolean): Promise<void> {
  await page.evaluate((on) => {
    if (on) document.documentElement.setAttribute("data-capture-clean", "1");
    else document.documentElement.removeAttribute("data-capture-clean");
    window.dispatchEvent(new Event("resize"));
  }, clean);
}

export async function seekClockToTime(page: Page, targetTime: string): Promise<void> {
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 30000 }).catch(() => {});
  await setCleanChrome(page, false);
  const activityBtn = page.getByRole("button", { name: "Show session activity" });
  await activityBtn.click();
  // The panel shows the clock as a chip that opens the time picker.
  await page.locator(".activity-time-chip:not([disabled])").click({ timeout: 15000 });
  const timeInput = page.locator(".activity-time-input");
  await timeInput.waitFor({ timeout: 15000 });
  await timeInput.fill(targetTime);
  await page.locator(".activity-jump-btn").click();
  const [th = 8, tm = 0] = targetTime.split(":").map(Number);
  const targetMinutes = th * 60 + tm;
  await page.waitForFunction(
    (wantMin) => {
      const dock = document.querySelector<HTMLElement>(".live-dock");
      if (dock?.getAttribute("aria-busy") !== "false") return false;
      const match = /(\d{2}):(\d{2})/.exec(dock.querySelector(".live-time")?.textContent ?? "");
      if (!match) return false;
      const curMin = Number(match[1]) * 60 + Number(match[2]);
      const diff = Math.min(Math.abs(curMin - wantMin), 1440 - Math.abs(curMin - wantMin));
      return diff <= 12;
    },
    targetMinutes,
    { timeout: 360000, polling: 150 },
  );
  await activityBtn.click();
  await setCleanChrome(page, true);
}

export const landingShotUrl = (origin: string, projectId: string): string =>
  `${origin}canvas/?project=${encodeURIComponent(projectId)}&quality=high&look=current&capture=landing#world`;

export function captureWorldUrl(
  origin: string,
  projectId: string,
  { look, capture, params: extra = {} }: { readonly look?: string; readonly capture?: string; readonly params?: Readonly<Record<string, string>> } = {},
): string {
  const params = new URLSearchParams({ project: projectId, ...(process.env.NOOPOLIS_SWIFTSHADER ? {} : { quality: "high" }) });
  params.set("look", look ?? "current");
  if (capture) params.set("capture", capture);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  return `${origin}canvas/?${params}#world`;
}

export async function openShotPage(page: Page, origin: string, shot: LandingShot): Promise<void> {
  const project = societyForCity(shot.city, shot);
  const startPose = sampleCameraPath(shot.keyframes, 0);
  const viewport = page.viewportSize() ?? { width: 1920, height: 1080 };
  const zoomScale = await captureZoomScale(project, viewport.width, viewport.height);
  pageZoomScale.set(page, zoomScale);
  const viewKey = "noopolis.view.v2." + project.id;
  const viewState = {
    view: "3d",
    cityVersion: 2,
    canvasLayout: 2,
    focus: project.id,
    selected: project.rootGroupId || project.id,
    cityAnchor: [...startPose.anchor],
    yaw: startPose.yaw,
    tilt: startPose.tilt,
    zoom: scaleCaptureZoom(startPose.zoom, zoomScale, shot.captureFov),
    orbitPan: { x: 0, y: 0 },
    outline: false,
    inspectorOpen: false,
    cityTourSeen: true,
    hideDistrictTitles: true,
  };
  await page.addInitScript(
    ({ key, value }) => {
      sessionStorage.setItem(key, value);
      localStorage.setItem("noopolis.prefs", JSON.stringify({ showNames: false }));
    },
    { key: viewKey, value: JSON.stringify(viewState) },
  );

  const url = landingShotUrl(origin, project.id);
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 60000 });

  await page.addStyleTag({ content: CAPTURE_CSS });
  await seekClockToTime(page, shot.targetTime);

  await prewarmFlightPath(page, shot);

  for (let i = 0; i < shot.settleTicks; i++) await captureSimulationStep(page);

  // Settle lazy vehicle/body GLBs and material KTX2 textures triggered by live actors before frame 0.
  const startClock = sampleShotFrameClocks(shot, 0);
  await applyCameraPose(page, startPose, shot.captureFov);
  await paintCaptureFrame(page, 0, startClock.daylightMinute, {
    ...(startClock.weather ? { weather: startClock.weather, weatherSnap: true } : {}),
    ...(startClock.weatherTimeSec !== undefined ? { rainTime: startClock.weatherTimeSec } : {}),
    ...(startClock.weatherSpeed !== undefined ? { weatherSpeed: startClock.weatherSpeed } : {}),
    ...(startClock.cloudState ? { cloudState: startClock.cloudState } : {}),
  });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await waitTilesSettled(page);
}


export function parseClockMinutes(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export interface CaptureFrameOverrides {
  readonly weather?: WeatherReading;
  readonly rainTime?: number;
  readonly weatherSpeed?: number;
  readonly cloudState?: { readonly driftX: number; readonly driftZ: number; readonly evolve: number };
  readonly weatherSnap?: boolean;
}

export async function paintCaptureFrame(
  page: Page,
  fraction: number,
  minute: number,
  overrides?: CaptureFrameOverrides,
): Promise<void> {
  await page.evaluate(
    (detail) => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail })),
    { fraction, minute, ...overrides },
  );
  await waitTilesSettled(page);
}

export async function readPageStats(page: Page): Promise<Record<string, string | undefined>> {
  const raw = await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane");
    const dock = document.querySelector<HTMLElement>(".live-dock");
    const captureHost = document.querySelector<HTMLElement>("[data-capture-ready-tick]");
    return {
      time: dock?.querySelector(".live-time")?.textContent?.trim(),
      sky: dock?.querySelector(".live-sky")?.textContent?.trim(),
      tick: pane?.dataset["liveTick"],
      walkers: pane?.dataset["drawnWalkers"],
      robots: pane?.dataset["drawnWalkerRobots"],
      bodyLooks: pane?.dataset["drawnBodyLooks"],
      vehicles: pane?.dataset["liveVehicles"],
      driving: pane?.dataset["liveCarsDriving"],
      trams: pane?.dataset["liveTrams"],
      trains: pane?.dataset["liveTrains"],
      buses: pane?.dataset["liveBuses"],
      tilesPending: pane?.dataset["mapTilesPending"],
      captureDaylightMinute: captureHost?.dataset["captureDaylightMinute"],
      captureDaylightPhase: captureHost?.dataset["captureDaylightPhase"],
      captureDaylightLight: captureHost?.dataset["captureDaylightLight"],
      captureWeatherCloud: captureHost?.dataset["captureWeatherCloud"],
      captureWeatherRain: captureHost?.dataset["captureWeatherRain"],
      captureWeatherWet: captureHost?.dataset["captureWeatherWet"],
      captureWeatherSun: captureHost?.dataset["captureWeatherSun"],
      captureWeatherWind: captureHost?.dataset["captureWeatherWind"],
      captureWeatherFog: captureHost?.dataset["captureWeatherFog"],
    };
  });
  const capturedMinute = raw.captureDaylightMinute !== undefined ? Number(raw.captureDaylightMinute) : NaN;
  const renderedTime = Number.isFinite(capturedMinute) ? formatClockMinute(capturedMinute) : raw.time;
  return {
    ...raw,
    renderedTime,
  };
}


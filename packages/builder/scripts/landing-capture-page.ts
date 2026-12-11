// The landing capture's page driver: opens a shot's city in the builder at its time and pose, steps the
// simulation one tick at a time and paints the frames between ticks.
import type { Page } from "playwright-core";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { amsterdamSociety, athensSociety, berlinSociety, florenceSociety, newYorkSociety, parisSociety, romeSociety, tokyoSociety } from "../src/simulation/cities/index.ts";
import { cameraPath, sampleCameraPath, type CameraSample, type LandingCityId, type LandingShot } from "./landing-shots.ts";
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
  project.liveSession = {
    ...project.liveSession,
    seed: shot.seed,
    speed: shot.speed,
  };
  project.liveWeather = { ...shot.weather };
  return project;
}

export async function applyCameraPose(page: Page, pose: CameraSample, captureFov?: number): Promise<void> {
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
  }, { ...pose, captureFov });
}

export async function waitTilesSettled(page: Page): Promise<void> {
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

export async function openShotPage(page: Page, origin: string, shot: LandingShot): Promise<void> {
  const project = societyForCity(shot.city, shot);
  const startPose = sampleCameraPath(shot.keyframes, 0);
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
    zoom: startPose.zoom,
    orbitPan: { x: 0, y: 0 },
    outline: false,
    inspectorOpen: false,
    cityTourSeen: true,
  };
  await page.addInitScript(
    ({ key, value }) => {
      sessionStorage.setItem(key, value);
    },
    { key: viewKey, value: JSON.stringify(viewState) },
  );

  const url = `${origin}canvas/?project=${encodeURIComponent(project.id)}&quality=high&capture=landing#world`;
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 60000 });

  await page.addStyleTag({ content: CAPTURE_CSS });
  await seekClockToTime(page, shot.targetTime);

  await prewarmFlightPath(page, shot);

  for (let i = 0; i < shot.settleTicks; i++) await captureSimulationStep(page);
}


export function parseClockMinutes(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export const readyTick = (page: Page) => page.locator("[data-capture-ready-tick]");

export async function captureSimulationStep(page: Page): Promise<void> {
  const prior = Number(await readyTick(page).getAttribute("data-capture-ready-tick"));
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:capture-step")));
  await page.waitForFunction(
    (tick) => Number(document.querySelector<HTMLElement>("[data-capture-ready-tick]")?.dataset["captureReadyTick"]) === tick,
    prior + 1,
    { timeout: 90000, polling: 20 },
  );
}

export async function paintCaptureFrame(page: Page, fraction: number, minute: number): Promise<void> {
  await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail })), { fraction, minute });
  await waitTilesSettled(page);
}

export async function readPageStats(page: Page): Promise<Record<string, string | undefined>> {
  return page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane");
    const dock = document.querySelector<HTMLElement>(".live-dock");
    return {
      time: dock?.querySelector(".live-time")?.textContent?.trim(),
      sky: dock?.querySelector(".live-sky")?.textContent?.trim(),
      tick: pane?.dataset["liveTick"],
      walkers: pane?.dataset["drawnWalkers"],
      vehicles: pane?.dataset["liveVehicles"],
      driving: pane?.dataset["liveCarsDriving"],
      trams: pane?.dataset["liveTrams"],
      trains: pane?.dataset["liveTrains"],
      buses: pane?.dataset["liveBuses"],
      tilesPending: pane?.dataset["mapTilesPending"],
    };
  });
}


// Shared headless browser capture and image encoding helpers used by landing media and preset cover scripts.
import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Page } from "playwright-core";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { openWithWorkspace } from "./workspace-driver.ts";

const execFileAsync = promisify(execFile);

export const CAPTURE_CSS = `
.topbar, .rail, .workspace-sidebar, .outline-panel, .inspector, .world-hud, .view-dock,
.stage-tools, .stage-bottom, .add-wrap, .orbit-nodes, .orbit-pages, .city-minimap, .map-dock, .gesture-hint,
.map-credit, .load-progress, .city-route-warning, .street-tooltip, .traffic-jump-banner,
.traffic-legend-card, .traffic-hotspots-layer, .v33-tools-host, .v33-tools-bar, .v33-building-bar,
.v33-dock-panel, .v33-build, .v33-build-mode, .v33-build-shelf, .v33-osm-credit, .v33-export-anchor,
.city-director-offer, .city-story-card, .world-builder-drawer, .link-sheet, #toast, #dialog,
.city-district, .city-building, .city-landmark {
  display: none !important;
  visibility: hidden !important;
}
.live-mount {
  opacity: 0 !important;
  pointer-events: none !important;
}
.shell, .map-panel, .map-stage, .orbit-pane, .orbit-space {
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

export interface CaptureCamera {
  readonly anchor?: readonly [number, number, number];
  readonly yaw?: number;
  readonly tilt?: number;
  readonly zoom?: number;
  readonly orbitPan?: { readonly x: number; readonly y: number };
  // The building to open (its place id, also the view's focus) and the floor it shows.
  readonly floor?: { readonly place: string; readonly index: number };
}

export interface OpenCaptureOptions {
  readonly camera?: CaptureCamera;
  readonly targetTime?: string;
  readonly settleTicks?: number;
  readonly waitRenderFrames?: number;
  readonly waitLiveTick?: boolean;
  readonly look?: string;
  readonly capture?: string;
  readonly readyTimeoutMs?: number;
  // More page address parameters, such as an overlay's.
  readonly params?: Readonly<Record<string, string>>;
}

export interface LiveCaptureStats {
  tick: string | undefined;
  walkers: string | undefined;
  robots: string | undefined;
  dots: string | undefined;
  vehicles: string | undefined;
  driving: string | undefined;
  trams: string | undefined;
  trains: string | undefined;
  buses: string | undefined;
}

export async function waitFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const step = (): void => {
          if (--left <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count,
  );
}

export async function readCaptureStats(page: Page): Promise<LiveCaptureStats> {
  return page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane");
    return {
      tick: pane?.dataset["liveTick"],
      walkers: pane?.dataset["drawnWalkers"],
      robots: pane?.dataset["drawnWalkerRobots"],
      dots: pane?.dataset["drawnWalkerDots"],
      vehicles: pane?.dataset["liveVehicles"],
      driving: pane?.dataset["liveCarsDriving"],
      trams: pane?.dataset["liveTrams"],
      trains: pane?.dataset["liveTrains"],
      buses: pane?.dataset["liveBuses"],
    };
  });
}

export async function jumpToClockTime(page: Page, targetTime: string): Promise<void> {
  const activityBtn = page.getByRole("button", { name: "Show session activity" });
  await activityBtn.click();
  // The panel shows the time as a chip; the field opens when it is clicked.
  await page.locator(".activity-time-chip").click();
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
      return curMin >= wantMin - 5 && curMin <= wantMin + 10;
    },
    targetMinutes,
    { timeout: 120000, polling: 150 },
  );
  await activityBtn.click();
}

export async function paintCaptureLighting(page: Page, minute: number): Promise<void> {
  await page.evaluate(
    (detail) => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail })),
    { fraction: 1, minute },
  );
  await page.waitForFunction(
    () => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0",
    { timeout: 120_000 },
  ).catch(() => {});
}

export function captureWorldUrl(
  origin: string,
  projectId: string,
  { look, capture, params: extra = {} }: Pick<OpenCaptureOptions, "look" | "capture" | "params"> = {},
): string {
  const params = new URLSearchParams({ project: projectId, ...(process.env.NOOPOLIS_SWIFTSHADER ? {} : { quality: "high" }) });
  params.set("look", look ?? "current");
  if (capture) params.set("capture", capture);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  return `${origin}canvas/?${params}#world`;
}

export async function openWorldForCapture(
  page: Page,
  origin: string,
  project: Society,
  options: OpenCaptureOptions = {},
): Promise<void> {
  const {
    camera, targetTime, settleTicks = 0, waitRenderFrames = 30,
    waitLiveTick = Boolean(targetTime || settleTicks > 0), look, capture, readyTimeoutMs = 60_000, params: extra = {},
  } = options;
  const viewKey = "noopolis.view.v2." + project.id;
  const viewState: Record<string, unknown> = {
    view: "3d",
    cityVersion: 2,
    canvasLayout: 2,
    focus: camera?.floor?.place ?? project.id,
    selected: project.rootGroupId || project.id,
    orbitPan: camera?.orbitPan ?? { x: 0, y: 0 },
    outline: false,
    inspectorOpen: false,
    cityTourSeen: true,
    hideDistrictTitles: true,
    ...(camera?.anchor ? { cityAnchor: [...camera.anchor] } : {}),
    ...(camera?.yaw !== undefined ? { yaw: camera.yaw } : {}),
    ...(camera?.tilt !== undefined ? { tilt: camera.tilt } : {}),
    ...(camera?.zoom !== undefined ? { zoom: camera.zoom } : {}),
    ...(camera?.floor ? { cityFloorPlace: camera.floor.place, cityFloor: camera.floor.index } : {}),
  };
  await page.addInitScript(
    ({ key, value }) => {
      sessionStorage.setItem(key, value);
    },
    { key: viewKey, value: JSON.stringify(viewState) },
  );

  const url = captureWorldUrl(origin, project.id, {
    ...(look !== undefined ? { look } : {}),
    ...(capture !== undefined ? { capture } : {}),
    params: extra,
  });
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const paneSelector = waitLiveTick
    ? '.orbit-pane[data-world-layer="meshes"][data-live-tick]'
    : '.orbit-pane[data-world-layer="meshes"]';
  await page.locator(paneSelector).waitFor({ timeout: readyTimeoutMs });
  await page.locator(".load-progress").waitFor({ state: "detached", timeout: readyTimeoutMs }).catch(() => {});

  if (waitLiveTick) {
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: readyTimeoutMs });
  }
  if (targetTime) {
    await jumpToClockTime(page, targetTime);
  }
  await page.addStyleTag({ content: CAPTURE_CSS });
  // Trigger a resize event so the WebGL renderer fills the full-screen viewport immediately.
  await page.evaluate(() => {
    window.dispatchEvent(new Event("resize"));
  });

  if (settleTicks > 0) {
    const arrivedTick = await page.evaluate(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"] ?? 0));
    await page.waitForFunction(
      (minTick) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"] ?? 0) >= minTick,
      arrivedTick + settleTicks,
      { timeout: 60000, polling: 100 },
    );
  }
  await waitFrames(page, waitRenderFrames);
}

// A landing page paints its first poster and preloads the next before any video: two posters and the page's own
// ~70 KB stay within its 300 KB first view.
const POSTER_MAX_BYTES = 110_000;

export async function encodeStillAvifAndWebp(
  pngPath: string,
  outDir: string,
  id: string,
): Promise<{ avifBytes: number; webpBytes: number }> {
  const avifPath = path.join(outDir, `${id}.avif`);
  const webpPath = path.join(outDir, `${id}.webp`);
  await encodeCoverAvif(pngPath, avifPath, POSTER_MAX_BYTES, 28);
  await execFileAsync("cwebp", ["-q", "78", "-m", "6", pngPath, "-o", webpPath]);
  const [avifStat, webpStat] = await Promise.all([stat(avifPath), stat(webpPath)]);
  return { avifBytes: avifStat.size, webpBytes: webpStat.size };
}

// Encode an AVIF cover, stepping quantizer up slightly if needed so every cover stays within maxBytes.
export async function encodeCoverAvif(
  pngPath: string,
  outPath: string,
  maxBytes = 40_000,
  startQ = 22,
): Promise<{ bytes: number; maxQ: number }> {
  let minQ = startQ;
  let maxQ = startQ + 12;
  for (let attempt = 0; attempt < 6; attempt++) {
    await execFileAsync("avifenc", ["--min", String(minQ), "--max", String(maxQ), "--speed", "6", "--yuv", "420", pngPath, outPath]);
    const size = (await stat(outPath)).size;
    if (size <= maxBytes || maxQ >= 54) return { bytes: size, maxQ };
    minQ += 4;
    maxQ += 4;
  }
  const size = (await stat(outPath)).size;
  return { bytes: size, maxQ };
}

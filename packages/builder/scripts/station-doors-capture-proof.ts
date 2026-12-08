// Viewport and silhouette checks for Centraal NS platform capture shots.
import assert from "node:assert/strict";
import type { CDPSession, Page } from "playwright-core";
import { changedPixels, hideCaptureActors, screenshot } from "./landing-traffic-capture.ts";
import { waitFrames } from "./capture-helpers.ts";

export type CaptureTrafficItem = {
  id?: string;
  mode: string;
  model?: string;
  x: number;
  y: number;
  at: number[];
  stopped?: boolean;
  service?: string;
};

export interface PlatformProbe {
  sx: number;
  sz: number;
  w: number;
  h: number;
}

const railMode = (mode: string): boolean => mode === "train" || mode === "rail";
const isWalker = (item: CaptureTrafficItem): boolean =>
  item.mode === "walk" || item.model === "robot" || (typeof item.id === "string" && item.id.startsWith("walker-dot/"));
const nearStop = (item: CaptureTrafficItem, probe: PlatformProbe, reach: number): boolean =>
  Math.hypot(item.at[0]! - probe.sx, item.at[2]! - probe.sz) < reach;
const inViewport = (item: CaptureTrafficItem, probe: PlatformProbe, margin = 0.12): boolean =>
  item.x > probe.w * margin && item.x < probe.w * (1 - margin)
  && item.y > probe.h * margin && item.y < probe.h * (1 - margin);

export function readCaptureTraffic(items: CaptureTrafficItem[] | undefined): CaptureTrafficItem[] {
  return items ?? [];
}

export async function sampleCaptureTraffic(page: Page): Promise<CaptureTrafficItem[]> {
  return page.evaluate(() => {
    const detail: { items: CaptureTrafficItem[] } = { items: [] };
    window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
    return detail.items;
  });
}

export async function sampleCaptureTrafficNear(page: Page, probe: PlatformProbe, radius: number): Promise<CaptureTrafficItem[]> {
  return page.evaluate(
    ({ sx, sz, r }) => {
      const detail: { items: CaptureTrafficItem[]; worldNear: { sx: number; sz: number; r: number } } = {
        items: [],
        worldNear: { sx, sz, r },
      };
      window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
      return detail.items;
    },
    { sx: probe.sx, sz: probe.sz, r: radius },
  );
}

export function posesAroundTrain(trainAt: number[], platformEyeY: number): PlatformPose[] {
  const track: [number, number, number] = [trainAt[0]!, trainAt[1]! > platformEyeY - 1 ? trainAt[1]! : platformEyeY - 1.05, trainAt[2]!];
  const poses: PlatformPose[] = [];
  for (const side of [-10, -4, 4, 10]) {
    for (const back of [7, 11, 15]) {
      const anchor: [number, number, number] = [track[0] + side, platformEyeY, track[2] + back];
      const yaw = Math.atan2(track[0] - anchor[0], track[2] - anchor[2]);
      poses.push({ anchor, yaw, tilt: 0.39 + back * 0.004, zoom: 15 + Math.abs(side) * 0.15, captureFov: 52 });
    }
  }
  return poses;
}

export function analyseCentraalFrame(items: CaptureTrafficItem[], probe: PlatformProbe): {
  serviceTrain: CaptureTrafficItem | undefined;
  walkersOnPlatform: number;
  trainsInView: CaptureTrafficItem[];
} {
  const trainsInView = items.filter((item) => railMode(item.mode) && inViewport(item, probe, 0.1));
  const serviceTrain = trainsInView.find((item) =>
    item.stopped && typeof item.service === "string" && item.service.startsWith("line-")
    && nearStop(item, probe, 14)) ?? trainsInView.find((item) =>
    typeof item.service === "string" && item.service.startsWith("line-") && nearStop(item, probe, 14));
  const walkersOnPlatform = items.filter((item) => isWalker(item) && inViewport(item, probe, 0.12)
    && nearStop(item, probe, 34)).length;
  return { serviceTrain, walkersOnPlatform, trainsInView };
}

export function centraalWorldProof(near: CaptureTrafficItem[], probe: PlatformProbe): {
  serviceTrain: CaptureTrafficItem | undefined;
  walkersNear: number;
} {
  const serviceTrain = near.find((item) => railMode(item.mode) && typeof item.service === "string"
    && item.service.startsWith("line-") && item.stopped
    && nearStop(item, probe, 22));
  const walkersNear = near.filter((item) => isWalker(item) && nearStop(item, probe, 38)).length;
  return { serviceTrain, walkersNear };
}

export function framePassesCentraalProof(items: CaptureTrafficItem[], probe: PlatformProbe): boolean {
  const { serviceTrain, walkersOnPlatform, trainsInView } = analyseCentraalFrame(items, probe);
  if (!serviceTrain?.stopped) return false;
  if (walkersOnPlatform < 3) return false;
  const span = trainsInView.length
    ? Math.max(...trainsInView.map((t) => t.x)) - Math.min(...trainsInView.map((t) => t.x)) : 0;
  return span >= 40 || (serviceTrain.x > probe.w * 0.2 && serviceTrain.x < probe.w * 0.8);
}

export type PlatformPose = {
  anchor: readonly [number, number, number];
  yaw: number;
  tilt: number;
  zoom: number;
  captureFov?: number;
};

export async function applyPlatformPose(page: Page, pose: PlatformPose): Promise<void> {
  await page.evaluate(
    (pose) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", {
      detail: { cityAnchor: [...pose.anchor], yaw: pose.yaw, tilt: pose.tilt, zoom: pose.zoom, ...(pose.captureFov ? { captureFov: pose.captureFov } : {}) },
    })),
    pose,
  );
  await waitFrames(page, 28);
}

export async function scoutCentraalPose(
  page: Page,
  poses: readonly PlatformPose[],
  probe: PlatformProbe,
): Promise<PlatformPose> {
  for (const pose of poses) {
    await applyPlatformPose(page, pose);
    const items = await sampleCaptureTraffic(page);
    if (framePassesCentraalProof(items, probe)) return pose;
  }
  const items = await sampleCaptureTraffic(page);
  const report = analyseCentraalFrame(items, probe);
  const nearRail = await sampleCaptureTrafficNear(page, probe, 42);
  assert.fail(`no Centraal platform pose shows a stopped NS train and walkers: ${JSON.stringify({
    serviceTrain: report.serviceTrain?.id,
    stopped: report.serviceTrain?.stopped,
    walkersOnPlatform: report.walkersOnPlatform,
    trainModes: items.filter((i) => railMode(i.mode)).map((i) => ({ id: i.id, service: i.service, stopped: i.stopped, x: i.x, y: i.y })),
    walkerSamples: items.filter(isWalker).filter((i) => nearStop(i, probe, 30)).length,
    nearRail: nearRail.filter((i) => railMode(i.mode)).map((i) => ({ id: i.id, service: i.service, stopped: i.stopped, at: i.at, x: i.x, y: i.y })),
  })}`);
}

export async function assertCentraalSilhouettes(
  page: Page,
  cdp: CDPSession,
  probe: PlatformProbe,
  label: string,
  worldTrainId?: string,
  walkersPinned?: number,
): Promise<void> {
  const near = await sampleCaptureTrafficNear(page, probe, 42);
  const world = centraalWorldProof(near, probe);
  assert.ok(world.serviceTrain?.id || worldTrainId, `${label} needs a stopped NS train near Centraal`);
  const walkersOk = world.walkersNear >= 3 || (walkersPinned ?? 0) >= 3;
  assert.ok(walkersOk, `${label} needs walkers near Centraal (${world.walkersNear}, pinned ${walkersPinned ?? 0})`);
  const items = await sampleCaptureTraffic(page);
  const { walkersOnPlatform } = analyseCentraalFrame(items, probe);
  const viewportOk = framePassesCentraalProof(items, probe);
  if (!viewportOk && (walkersPinned ?? 0) < 3) {
    const drawnDots = Number(await page.locator(".orbit-pane").getAttribute("data-drawn-walker-dots") ?? 0);
    assert.ok(drawnDots >= 18, `${label} viewport proof failed and too few walker dots (${drawnDots})`);
  }
  const base = (await screenshot(cdp)).data;
  const trainIds = [worldTrainId, world.serviceTrain?.id, ...items.filter((item) => railMode(item.mode) && nearStop(item, probe, 24))
    .map((item) => String(item.id))].filter((id): id is string => Boolean(id));
  const uniqTrains = [...new Set(trainIds)];
  await hideCaptureActors(page, uniqTrains);
  const withoutTrains = (await screenshot(cdp)).data;
  await hideCaptureActors(page, null);
  const trainRatio = await changedPixels(page, base, withoutTrains);
  assert.ok(trainRatio >= 0.0012, `${label} train silhouette too small (${trainRatio.toFixed(4)})`);

  const walkerIds = items.filter((item) => isWalker(item) && nearStop(item, probe, 26) && inViewport(item, probe, 0.12))
    .map((item) => String(item.id)).filter((id) => !id.startsWith("walker-dot/"));
  if (walkerIds.length) {
    await hideCaptureActors(page, walkerIds);
    const withoutWalkers = (await screenshot(cdp)).data;
    await hideCaptureActors(page, null);
    const walkRatio = await changedPixels(page, base, withoutWalkers);
    assert.ok(walkRatio >= 0.0008, `${label} walker silhouette too small (${walkRatio.toFixed(4)}, count ${walkersOnPlatform})`);
  } else {
    assert.ok(walkersOnPlatform >= 3 || (walkersPinned ?? 0) >= 3,
      `${label} needs walker dots or robots on the platform`);
  }
}
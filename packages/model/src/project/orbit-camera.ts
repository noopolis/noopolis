import type { Society } from "./schema.ts";
import type { SkinCamera } from "../skins/registry.ts";

export interface Point3 { x: number; y: number; z: number }
export const clampTilt = (angle: number): number => Math.max(-0.85, Math.min(1, angle));
export const homeOrbit: SkinCamera = { yaw: -0.56, tilt: 0.56 };
export const cityHome: SkinCamera = { yaw: -0.65, tilt: 0.64 };

// Real cities use a closer opening on portrait viewports so the streets fill the phone screen.
export const openingPortraitZoom = (w: number, h: number): number =>
  w <= 0 || h <= w * 1.15 ? 1 : Math.min(2.8, Math.max(1.4, (h / w) * 1.25));
export const isometric: SkinCamera = { yaw: -Math.PI / 4, tilt: Math.atan(1 / Math.sqrt(2)), orthographic: true };
// A mind faces the viewer three quarters on, so its face and open cranium both show.
export const mindHome: SkinCamera = { yaw: -0.42, tilt: 0.56, orthographic: true };

export function projectCamera(s: Pick<Society, "teams" | "projectType" | "rootGroupId">): SkinCamera {
  const root = s.teams.find((team) => team.id === s.rootGroupId);
  return s.projectType === "organization" || root?.groupType === "Organization" ? isometric : homeOrbit;
}

export function dragOrbit(camera: SkinCamera, start: SkinCamera, dx: number, dy: number): void {
  camera.yaw = start.yaw + dx * 0.009;
  camera.tilt = clampTilt(start.tilt + dy * 0.008);
}

export function projectOrbit({ x, y, z }: Point3, yaw: number, tilt: number, orthographic = false): Point3 & { k: number } {
  const horizontal = x * Math.cos(yaw) - z * Math.sin(yaw);
  const forward = x * Math.sin(yaw) + z * Math.cos(yaw);
  const depth = y * Math.sin(tilt) + forward * Math.cos(tilt);
  const k = orthographic ? 1 : 440 / (480 - depth);
  return { x: horizontal * k, y: (forward * Math.sin(tilt) - y * Math.cos(tilt)) * k, z: depth, k };
}

// Inverse of the home projection on the ground plane, for a layout fitted to the viewport.
export function floorPoint(x: number, y: number, { yaw, tilt, orthographic }: SkinCamera = homeOrbit): Point3 {
  const forward = orthographic ? y / Math.sin(tilt) : (480 * y) / (440 * Math.sin(tilt) + y * Math.cos(tilt));
  const across = orthographic ? x : (x * (480 - forward * Math.cos(tilt))) / 440;
  return {
    x: across * Math.cos(yaw) + forward * Math.sin(yaw),
    y: 0,
    z: -across * Math.sin(yaw) + forward * Math.cos(yaw),
  };
}

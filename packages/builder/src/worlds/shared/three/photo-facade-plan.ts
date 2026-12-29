// Decides which photo front sheets stand in memory: sharp ones close by, half size ones up the street, none beyond.
// Pure numbers: no three.js and no DOM imports.
import { CITY_UNIT } from "@noopolis/model";
import type { PhotoFacadeAtlasEntry } from "./photo-facade-types.ts";

export type PhotoFacadeTier = "none" | "phone" | "full";

export interface PhotoFacadeLimits {
  /** Map units from the camera up to which a sheet is sharp, and up to which it shows at all. */
  readonly near: number;
  readonly far: number;
  /** Texture bytes that all sheets together may hold. */
  readonly bytes: number;
}

const MB = 2 ** 20;
export const DESKTOP_FACADES: PhotoFacadeLimits = { near: 50 / CITY_UNIT, far: 200 / CITY_UNIT, bytes: 380 * MB };
export const PHONE_FACADES: PhotoFacadeLimits = { near: 0, far: 120 / CITY_UNIT, bytes: 140 * MB };
/** A sheet that is in memory stays until the camera is this much farther away, so a step back and forth loads nothing. */
const STAY = 1.3;

/** Texture memory of a sheet with its mip levels; the half size sheet has a quarter of the pixels. */
export function facadeBytes(atlas: Pick<PhotoFacadeAtlasEntry, "width" | "height">, tier: PhotoFacadeTier): number {
  return tier === "none" ? 0 : atlas.width * atlas.height * 16 / 3 / (tier === "full" ? 1 : 4);
}

export function boxDistance([l, r, n, f]: PhotoFacadeAtlasEntry["box"], x: number, z: number): number {
  return Math.hypot(Math.max(l - x, 0, x - r), Math.max(n - z, 0, z - f));
}

/** The size each sheet should have now, nearest first; when the memory is full the farthest sheets go without. */
export function planPhotoFacades(
  atlases: ReadonlyMap<string, PhotoFacadeAtlasEntry>,
  at: readonly [number, number],
  held: (zone: string) => PhotoFacadeTier,
  limits: PhotoFacadeLimits,
): Map<string, PhotoFacadeTier> {
  const order = [...atlases.values()].map((atlas) => ({ atlas, away: boxDistance(atlas.box, at[0], at[1]) })).sort((a, b) => a.away - b.away || a.atlas.id.localeCompare(b.atlas.id));
  const plan = new Map<string, PhotoFacadeTier>();
  let bytes = 0;
  for (const { atlas, away } of order) {
    const now = held(atlas.id), reach = (limit: number, stays: boolean): boolean => limit > 0 && away <= limit * (stays ? STAY : 1);
    const wish: PhotoFacadeTier[] = reach(limits.near, now === "full") ? ["full", "phone"] : reach(limits.far, now !== "none") ? ["phone"] : [];
    const tier = wish.find((t) => bytes + facadeBytes(atlas, t) <= limits.bytes) ?? "none";
    bytes += facadeBytes(atlas, tier);
    plan.set(atlas.id, tier);
  }
  return plan;
}

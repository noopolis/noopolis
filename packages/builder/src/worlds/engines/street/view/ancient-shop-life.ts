// People at the open shops of Rome in the Detailed look: someone who looks at the goods, two who talk before the door,
// three in a ring. The crowd of the simulation walks past them. Like the figures of night-street-life.ts they are
// scenery and never enter a resident's history.
import { visibleGroundBounds, type SceneCamera } from "../../../shared/layout/index.ts";
import { renderLook } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { groundSurfaceY, groundTrianglesVersion } from "../layout/city-ground-level.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import type { NightPose } from "../layout/red-window-figures.ts";
import { ancientNight, type LitShop } from "../three/ancient-night.ts";
import { hashOf } from "../three/city-backdrop-sink.ts";

// How far from the eye they still stand, and the most of them at once.
const NEAR = 45, MOST = 240;

/** The share of the shops with people before them: busy by day, fewer after dark, none in the dead of night. */
export const shopTrade = (minute: number): number =>
  minute < 390 || minute >= 1410 ? 0 : minute < 1200 ? 0.6 : 0.6 - 0.2 * Math.min(1, (minute - 1200) / 120);

/** The people before one shop: out of the wall, along it, the way they look (0 is into the shop) and what they do. */
function company(pick: number): readonly (readonly [out: number, along: number, turn: number, activity: string])[] {
  const kind = (pick >>> 7) % 10, side = pick & 1 ? 1 : -1;
  if (kind < 4) return [[0.42, 0.16 * side, 0.25 * side, "browsing"]];
  if (kind < 6) return [[0.42, 0.16 * side, 0.1, "browsing"], [0.5, -0.24 * side, -0.5 * side, "listening"]];
  if (kind < 8) return [[0.72, -0.25, Math.PI / 2, "talking"], [0.78, 0.25, -Math.PI / 2, "listening"]];
  return [[0.55, -0.28, Math.PI / 2 + 0.4, "listening"], [0.6, 0.28, -Math.PI / 2 - 0.4, "talking"], [1.02, 0.02 * side, 0, "listening"]];
}

const standing = new WeakMap<LitShop, { version: number; poses: readonly NightPose[] }>();
function people(map: CityMap, shop: LitShop, pick: number, index: number): readonly NightPose[] {
  const version = map.hasTerrain ? groundTrianglesVersion(map) : 0;
  let cached = standing.get(shop);
  if (!cached || cached.version !== version) {
    const { at: [x, z], out: [nx, nz] } = shop, inward = Math.atan2(-nz, -nx);
    const poses = company(pick).map(([out, along, turn, activity], k): NightPose => {
      // The point of a shop lies 0.4 before its wall.
      const px = x + nx * (out - 0.4) - nz * along, pz = z + nz * (out - 0.4) + nx * along;
      return { id: `shop.${index}.${k}`, mode: "walk", posture: "standing", moving: false, offstage: false, activity,
        at: [px, map.hasTerrain ? groundSurfaceY(map, px, pz) : WALK_Y, pz], heading: inward + turn };
    });
    standing.set(shop, (cached = { version, poses }));
  }
  return cached.poses;
}

// Keep only the last view per map. A new terrain tile can move feet even when the camera is still.
interface ShopView {
  ex: number; ez: number; real: boolean;
  minX: number; maxX: number; minZ: number; maxZ: number;
  share: number; version: number; poses: readonly NightPose[];
}
const views = new WeakMap<CityMap, ShopView>();

/** The people at the shops this camera sees. */
export function shopLife(map: CityMap, minute: number, camera: SceneCamera): readonly NightPose[] {
  const share = shopTrade(minute);
  if (!share || renderLook() !== "detailed") return [];
  const [ex = 0, , ez = 0] = camera.perspective?.eye ?? [], real = !!camera.perspective;
  const [minX, maxX, minZ, maxZ] = visibleGroundBounds(camera, WALK_Y + map.groundOffset(ex, ez), 4);
  const last = views.get(map), version = map.hasTerrain ? groundTrianglesVersion(map) : 0;
  if (last && last.version === version && last.share === share && last.real === real && last.ex === ex && last.ez === ez &&
    last.minX === minX && last.maxX === maxX && last.minZ === minZ && last.maxZ === maxZ) return last.poses;
  const poses: NightPose[] = [], { shops } = ancientNight(map);
  for (let i = 0; i < shops.length && poses.length < MOST; i++) {
    const shop = shops[i]!;
    if (!shop.level) continue;
    const x = shop.at[0], z = shop.at[1];
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    if (real && Math.hypot(x - ex, z - ez) > NEAR) continue;
    const pick = hashOf(i * 7 + 3);
    if ((pick >>> 12) % 1000 < share * 1000) poses.push(...people(map, shop, pick, i));
  }
  views.set(map, { ex, ez, real, minX, maxX, minZ, maxZ, share, version, poses });
  return poses;
}

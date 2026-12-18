import { CITY_UNIT } from "@noopolis/model";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import type { StreetSite } from "../layout/ancient-street-sites.ts";
import { streetSurvey } from "../layout/pompeii-street-sites.ts";
import { treadHeight } from "./ancient-street-kit.ts";
import { crossingLevel } from "./ancient-street-detail.ts";

const ease = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};

// Keep progress on the recorded route. Only the draw pose shifts laterally to clear
// the stones, so a cart never loses distance or reserves a junction for an extra tick.
function onRow(map: CityMap, site: StreetSite, pose: TrafficPose, cart: boolean): TrafficPose {
  const [x = 0, y = 0, z = 0] = pose.at!, [cx, cz] = site.at;
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  const u = ((x - cx) * c + (z - cz) * s) * CITY_UNIT, v = ((z - cz) * c - (x - cx) * s) * CITY_UNIT;
  if (!cart) {
    if (Math.abs(u) > 1 || Math.abs(v) > (site.count === 1 ? .85 : 2.15)) return pose;
    const rise = ease((1 - Math.abs(u)) / .43);
    const top = crossingLevel(map, site) + map.groundOffset(x, z) + (site.height ?? treadHeight) / CITY_UNIT;
    return { ...pose, at: [x, y + rise * Math.max(0, top - y), z] };
  }
  const heading = pose.heading ?? site.yaw;
  const direction = Math.cos(heading - site.yaw);
  if (Math.abs(v) > 1.8 || Math.abs(direction) < .84) return pose;
  // The axle trails the cart origin by .876 m. Blend back to its lane after it clears.
  const blend = ease((4 - Math.abs(u - Math.sign(direction) * .876)) / 2.6);
  if (!blend) return pose;
  const px = x + s * v * blend / CITY_UNIT, pz = z - c * v * blend / CITY_UNIT;
  const turn = Math.asin(Math.sin(site.yaw - heading) * Math.sign(direction));
  const road = crossingLevel(map, site) + map.groundOffset(px, pz);
  return { ...pose, heading: heading + turn * blend, at: [px, y + (road - y) * blend, pz] };
}

export function ancientStreetTraffic(poses: readonly TrafficPose[], map?: CityMap): readonly TrafficPose[] {
  const survey = map && streetSurvey(map);
  if (!map || !survey) return poses;
  return poses.map(pose => {
    const cart = pose.mode === "cart" || pose.mode === "drive" || pose.vehicleModel === "cart";
    if ((!cart && pose.mode !== "walk") || pose.parked || pose.inside || pose.offstage || !pose.at || pose.moving === false) return pose;
    const [x = 0, , z = 0] = pose.at;
    for (const site of survey.sites) {
      if (Math.abs(x - site.at[0]) > 2.3 || Math.abs(z - site.at[1]) > 2.3 || site.kind !== "crossing") continue;
      const next = onRow(map, site, pose, cart);
      if (next !== pose) return next;
    }
    return pose;
  });
}

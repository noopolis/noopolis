// The lit shop fronts of a city at night, whose light falls on the pavement before them in the Detailed look
// (shared/three/lamp-field.ts). A city whose shops are known (shops.json) lights the fronts its windows show lit. In
// the others the ground floors the facade shader lights do: shops, and the glazed fronts of towers.
import { FacadeStyle, shopFrontsOf, type LampField, type LitFront } from "../../../shared/three/index.ts";
import { inFootprint, shopNight } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { cityById } from "../layout/city-registry.ts";
import { outwardNormal } from "./city-backdrop-ancient.ts";
import { facadeStyle } from "./city-backdrop-facades.ts";
import { modernFacadeStyle } from "./city-backdrop-zakkyo.ts";
import { hasAncientNight } from "./ancient-props.ts";

// How bright the glazed ground floors of a style are on the whole: most windows of a shop are lit, fewer of a tower.
const LIT: Partial<Record<number, number>> = { [FacadeStyle.shop]: 0.8, [FacadeStyle.curtain]: 0.45 };
// The city that has its shops in a file, and how long its night waits for it.
const SHOPS_KNOWN = "berlin", WAIT_MS = 4000;
const SHORT = 0.8;

/** Whether street lamps light a city: its air holds their glow (city.json `air`). */
export function litByLamps(city: string): boolean {
  if (hasAncientNight(city)) return false;
  try { return (cityById(city).definition.air?.glowLevel ?? 0) > 0.1; } catch { return false; }
}

/** The fronts of shops.json that shine: five numbers each, the code and the two ends in tenths of a unit. */
export function knownFronts(fronts: readonly number[]): LitFront[] {
  const lit: LitFront[] = [];
  for (let i = 0; i + 4 < fronts.length; i += 5) {
    const light = shopNight(fronts[i]! & 255);
    if (light) lit.push([[fronts[i + 1]! / 10, fronts[i + 2]! / 10], [fronts[i + 3]! / 10, fronts[i + 4]! / 10], light]);
  }
  return lit;
}

/** The lit ground floors of a map whose shops are not known: the free walls of its shops and towers. */
export function* guessedFronts(map: CityMap): Generator<void, LitFront[]> {
  const lit: LitFront[] = [];
  // The style alone: whole shells with their roofs would take Amsterdam 6 s and 36 MB.
  const styleOf = cityStreetscape(map.city)?.modernFacades && !cityById(map.city).definition.roofs ? (b: MapBuilding) => modernFacadeStyle(map.city, b) : facadeStyle;
  let count = 0;
  for (const b of map.buildings) {
    if (++count % 40 === 0) yield;
    const ring = b.rings[0];
    if (!ring || b.hidden || b.outline || b.base > 0) continue;
    const light = LIT[styleOf(b)];
    if (!light) continue;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (length < SHORT) continue;
      const n = outwardNormal(a, c, length, b.rings), x = (a[0] + c[0]) / 2 + n[0] * 0.5, z = (a[1] + c[1]) / 2 + n[1] * 0.5;
      if (!map.buildingsNear(x, z, 0.1).some((other) => other !== b && !other.hidden && inFootprint([x, z], other.rings))) lit.push(n[0] * (c[1] - a[1]) > n[1] * (c[0] - a[0]) ? [c, a, light] : [a, c, light]);
    }
  }
  return lit;
}

/** Works out the lit fronts of a map, then the field of its lamps with them. */
export function* withFronts(map: CityMap, field: (fronts: readonly LitFront[]) => Generator<void, LampField>): Generator<void, LampField> {
  if (map.city !== SHOPS_KNOWN) return yield* field(yield* guessedFronts(map));
  const asked = shopFrontsOf(map.city), until = performance.now() + WAIT_MS;
  let known: readonly LitFront[] | undefined = asked ? undefined : [];
  asked?.then((fronts) => { known = knownFronts(fronts); }).catch(() => { known = []; });
  while (!known && performance.now() < until) yield;
  return yield* field(known ?? []);
}

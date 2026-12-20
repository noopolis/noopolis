// The Linked simulations sheet as data (Design-Board v33 buildbridge, buildbridgedone): the route, the update a
// sender sends now and next, read from its real deliveries, and the words for an update's weather.
import type { LinkDelivery, LinkEvery } from "../../simulation/live/index.ts";
import { formatSimClock } from "../shared/index.ts";

export const EVERY_LABEL: Record<LinkEvery, string> = { 15: "15 min", 60: "Every 1 h", 360: "Every 6 h" };
export const EVERY_SHORT: Record<LinkEvery, string> = { 15: "15 min", 60: "1 h", 360: "6 h" };
export const EVERY_WORD: Record<LinkEvery, string> = { 15: "15-minute", 60: "hourly", 360: "six-hourly" };

const COMPASS = ["North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"];
/** Where the wind of an update comes from: the weather model's direction is where it blows to. */
export function windFrom(values: Record<string, number>): string | undefined {
  const towards = values["weather_direction"];
  if (towards === undefined) return undefined;
  const from = (((towards + 180) % 360) + 360) % 360;
  return COMPASS[Math.round(from / 45) % 8];
}

/** An update's temperature as the board writes it. */
export const degrees = (values: Record<string, number>): string | undefined =>
  values["temperature"] === undefined ? undefined : Math.round(values["temperature"]) + " C";

export interface LinkMoment { last: LinkDelivery; lastAt: string; next?: LinkDelivery; nextAt?: string }
/** The update sent last by sender tick `tick` and the one after it, on the sender's clock from `start`. Before the
 *  session plays, the first update is the last one sent. */
export function linkMoment(deliveries: readonly LinkDelivery[], start: number, tick: number): LinkMoment | undefined {
  let index = 0;
  while (index + 1 < deliveries.length && (deliveries[index + 1]?.sourceTick ?? Infinity) <= tick) index++;
  const last = deliveries[index], next = deliveries[index + 1];
  if (!last) return undefined;
  return { last, lastAt: formatSimClock(start + last.minute), ...(next && { next, nextAt: formatSimClock(start + next.minute) }) };
}

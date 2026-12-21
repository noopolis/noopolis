// The Linked simulations sheet as data (Design-Board v33 buildbridge, buildbridgedone): the route, the update a
// sender sends now and next, read from its real deliveries, and the words for an update's weather.
import type { LinkDelivery, LinkEvery } from "../../simulation/live/index.ts";
import type { WorldLinkMarks } from "../../worlds/contract/index.ts";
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

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
/** How far and which way `to` lies from `from` (latitude, longitude): the great-circle distance in whole kilometres,
 *  the starting bearing in degrees from north and its eight-point compass letters. */
export function linkDistance(from: readonly [number, number], to: readonly [number, number]): { km: number; bearing: number; compass: string } {
  const rad = Math.PI / 180, [la1, lo1] = [from[0] * rad, from[1] * rad], [la2, lo2] = [to[0] * rad, to[1] * rad];
  const a = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
  const km = Math.round(2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a))));
  const y = Math.sin(lo2 - lo1) * Math.cos(la2), x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(lo2 - lo1);
  const bearing = ((Math.atan2(y, x) / rad) + 360) % 360;
  return { km, bearing, compass: POINTS[Math.round(bearing / 45) % 8]! };
}

/** A distance and its way, as the board writes it: "576 km E". */
export const distanceText = ({ km, compass }: { km: number; compass: string }): string => `${km} km ${compass}`;

const EVERY_MARK: Record<LinkEvery, string> = { 15: "Every 15 min", 60: "Hourly", 360: "Every 6 h" };
/** Whether weather crosses now: only a link the receiver approved and nobody paused delivers. */
export type LinkStatus = "active" | "paused" | "pending";
export interface LinkEnds { here: string; other: string; sends: boolean; every: LinkEvery; status: LinkStatus }
/** The marks a link draws over this world's map, or null when either city has no place on the globe. They name no
 *  update time, and only a delivering link says it sends or receives. */
export function linkMarks({ here, other, sends, every, status }: LinkEnds, at: readonly [number, number] | null,
  otherAt: readonly [number, number] | null): WorldLinkMarks | null {
  if (!at || !otherAt) return null;
  const distance = linkDistance(at, otherAt), pace = EVERY_MARK[every], receiver = sends ? other : here;
  const doing = status === "active" ? `${sends ? "Sends" : "Receives"} weather · ${pace}`
    : status === "paused" ? "Link paused · Keeps its own weather" : `Waiting for ${receiver} to accept`;
  const link = status === "active" ? { title: `Link active · ${pace}`, detail: "One-way weather · Separate memories" }
    : status === "paused" ? { title: `Link paused · ${pace}`, detail: "No weather crosses · Separate memories" }
    : { title: "Link pending · Not approved", detail: `No weather crosses until ${receiver} accepts` };
  return {
    here: { title: `${here} (This city)`, detail: doing },
    link,
    away: { title: `${other} · ${distanceText(distance)} (Linked)`, detail: "Off-map · Own clock · Separate memory", bearing: distance.bearing },
    chips: ["One-way weather link", "Separate clocks & memories"],
  };
}

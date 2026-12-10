// What an agent is doing right now, in words with place mentions: waiting for transit, travelling or at a place.
import type { FrameAgent } from "../../simulation/live/index.ts";
import { feedText, type FeedPart, type MentionResolver } from "../shared/index.ts";

export interface PovInput {
  places: Record<string, unknown>;
  cohortIds?: readonly string[] | undefined;
  minutesPerTick?: number | undefined;
  settings: {
    startMinute?: number | undefined;
    roadLabels?: Record<string, string> | undefined;
    anchors?: Record<string, string> | undefined;
    unmapped?: readonly string[] | undefined;
    transitLines?: Readonly<Record<string, { name: string; ref?: string; mode: string }>> | undefined;
  };
}

/** A service an agent waits for, in words: "the lift", "the tram M2", and the vehicle it comes in. */
export function serviceWords(service: string | undefined, input: PovInput | null): { label: string; vehicle: string } {
  if (!service) return { label: "transit", vehicle: "ride" };
  if (service.startsWith("lift/")) return { label: "the lift", vehicle: "lift" };
  const line = input?.settings.transitLines?.[service];
  const vehicle = line?.mode.toLowerCase() || "ride";
  if (line) return { label: line.ref ? "the " + vehicle + " " + line.ref : "the " + line.name, vehicle };
  return { label: "the " + (service.split("/").at(-1) ?? service).replace(/[-_]+/g, " "), vehicle };
}

const placeFallback = (id: string): string => id.replace(/^place[-_]?/i, "").replace(/[-_]+/g, " ");

export const resolvePlacePart = (resolver: MentionResolver | null, input: PovInput | null, id: string | undefined): FeedPart | undefined => {
  if (!id) return undefined;
  if (resolver) return resolver.resolvePlace(id, placeFallback(id));
  const raw = input?.places?.[id];
  return typeof raw === "object" && raw !== null && "label" in raw && typeof raw.label === "string" ? raw.label : placeFallback(id);
};

export const isWaitingTransit = (fa: FrameAgent): boolean =>
  Boolean(fa.stage && /wait|board|stop/i.test(fa.stage)) || Boolean(fa.awaitingEntry);

export const describeActivity = (
  fa: FrameAgent | undefined,
  input: PovInput | null,
  resolver: MentionResolver | null,
): { activity: string; activityParts: FeedPart[]; mode: string; place: string; placePart?: FeedPart | undefined } => {
  if (!fa) return { activity: "Standing by", activityParts: ["Standing by"], mode: "Idle", place: "Starting location" };
  const destPart = resolvePlacePart(resolver, input, fa.to);
  const herePart = resolvePlacePart(resolver, input, fa.place || fa.from);
  const here = herePart ? feedText([herePart]) : "";
  const mode = fa.mode || (fa.footMoving ? "Walk" : "Idle");
  if (isWaitingTransit(fa)) {
    const { label } = serviceWords(fa.service, input);
    const parts: FeedPart[] = destPart ? [`Waiting for ${label} to `, destPart] : [`Waiting for ${label}`];
    return { activity: feedText(parts), activityParts: parts, mode, place: here || "Transit stop", placePart: herePart };
  }
  if (fa.to && (fa.progress ?? 1) < 0.99) {
    const verb = mode === "Car" ? "Driving" : mode === "Bus" ? "Riding the bus" : mode === "Train" ? "Riding the train" : mode === "Bicycle" ? "Cycling" : "Walking";
    const parts: FeedPart[] = destPart ? [`${verb} to `, destPart] : [`${verb} to destination`];
    return { activity: feedText(parts), activityParts: parts, mode, place: here || "In transit", placePart: herePart };
  }
  const parts: FeedPart[] = herePart ? ["At ", herePart] : ["Working"];
  return { activity: feedText(parts), activityParts: parts, mode: "At place", place: here || "Workspace", placePart: herePart };
};

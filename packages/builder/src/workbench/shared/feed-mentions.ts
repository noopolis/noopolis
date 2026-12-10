// Structured mentions for chronological live and replay feeds: resolves agent, crowd member,
// place and group ids against the project and session metadata without ever scanning plain text.
import type { Person, Society, Team } from "@noopolis/model";

export type MentionKind = "agent" | "crowd" | "place" | "group";
export type MentionAction = "follow-agent" | "visit-place";

export interface MentionPart {
  readonly kind: MentionKind;
  readonly id: string;
  readonly label: string;
  readonly action: MentionAction;
}

export type FeedPart = string | MentionPart;

export interface MentionContext {
  readonly places?: Readonly<Record<string, unknown>> | undefined;
  readonly anchors?: Readonly<Record<string, string>> | undefined;
  readonly unmapped?: readonly string[] | undefined;
  readonly cohortIds?: readonly string[] | undefined;
  readonly liveAgentIds?: ReadonlySet<string> | undefined;
}

export interface MentionResolver {
  resolveActor(rawId: string | undefined): FeedPart | undefined;
  resolvePlace(rawId: string | undefined, fallbackLabel?: string): FeedPart | undefined;
  resolveGroup(rawId: string | undefined): FeedPart | undefined;
  resolveTarget(rawId: string | undefined): MentionPart | undefined;
}

export function isMentionPart(part: FeedPart): part is MentionPart {
  return typeof part !== "string";
}

export function feedText(parts: readonly FeedPart[]): string {
  return parts.map((part) => (typeof part === "string" ? part : part.label)).join("");
}

export function mentionAriaLabel(part: MentionPart): string {
  return part.action === "follow-agent" ? `Follow ${part.label}` : `Go to ${part.label}`;
}

export function placeLabelOf(place: unknown): string | undefined {
  return typeof place === "object" && place !== null && "label" in place && typeof place.label === "string" && place.label
    ? place.label
    : undefined;
}

function stripPrefix(raw: string, prefix: string): string {
  return raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
}

export function createMentionResolver(project: Society, context?: MentionContext): MentionResolver {
  const peopleById = new Map<string, Person>(project.people.map((person) => [person.id, person]));
  const teamsById = new Map<string, Team>(project.teams.map((team) => [team.id, team]));
  const outdoorById = new Map<string, { id: string; name: string }>(
    (project.outdoorPlaces ?? []).map((place) => [place.id, place]),
  );
  const cohortSet = new Set(context?.cohortIds ?? []);
  const unmappedSet = new Set(context?.unmapped ?? []);

  const isCrowdId = (id: string): boolean => {
    const dot = id.indexOf(".");
    return (dot > 0 && cohortSet.has(id.slice(0, dot))) || Boolean(context?.liveAgentIds?.has(id));
  };

  // A crowd member in words: "rush-drivers.308" is "Rush drivers #308".
  const crowdLabel = (id: string): string => {
    const words = id.replace(/\.(\d+)$/, " #$1").replace(/[-_.]+/g, " ").trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
  };

  function resolveActor(rawId: string | undefined): FeedPart | undefined {
    if (!rawId) return undefined;
    const id = stripPrefix(rawId, "agent:");
    const person = peopleById.get(id);
    if (person) return { kind: "agent", id: person.id, label: person.name, action: "follow-agent" };
    if (isCrowdId(id)) return { kind: "crowd", id, label: crowdLabel(id), action: "follow-agent" };
    const team = teamsById.get(id);
    if (team) return { kind: "group", id: team.id, label: team.name, action: "visit-place" };
    return rawId;
  }

  function resolvePlace(rawId: string | undefined, fallbackLabel?: string): FeedPart | undefined {
    if (!rawId) return undefined;
    const key = stripPrefix(rawId, "place:");
    const anchored = context?.anchors?.[key] ?? key;
    const slash = anchored.indexOf("/");
    const base = slash > 0 ? anchored.slice(0, slash) : anchored;
    const team = teamsById.get(base);
    const outdoor = outdoorById.get(base);
    const label = placeLabelOf(context?.places?.[key]) ?? team?.name ?? outdoor?.name ?? fallbackLabel ?? key;
    if (unmappedSet.has(key)) return label;
    if (team || outdoor) return { kind: "place", id: anchored, label, action: "visit-place" };
    return label;
  }

  function resolveGroup(rawId: string | undefined): FeedPart | undefined {
    if (!rawId) return undefined;
    const team = teamsById.get(rawId);
    if (team) return { kind: "group", id: team.id, label: team.name, action: "visit-place" };
    return rawId;
  }

  function resolveTarget(rawId: string | undefined): MentionPart | undefined {
    if (!rawId) return undefined;
    if (rawId.startsWith("agent:")) {
      const part = resolveActor(rawId);
      return part && isMentionPart(part) ? part : undefined;
    }
    if (rawId.startsWith("place:")) {
      const part = resolvePlace(rawId);
      return part && isMentionPart(part) ? part : undefined;
    }
    const person = peopleById.get(rawId);
    if (person) return { kind: "agent", id: person.id, label: person.name, action: "follow-agent" };
    if (isCrowdId(rawId)) return { kind: "crowd", id: rawId, label: rawId, action: "follow-agent" };
    if (!unmappedSet.has(rawId)) {
      const anchored = context?.anchors?.[rawId] ?? rawId;
      const slash = anchored.indexOf("/");
      const base = slash > 0 ? anchored.slice(0, slash) : anchored;
      const team = teamsById.get(base);
      const outdoor = outdoorById.get(base);
      if (outdoor) {
        const label = placeLabelOf(context?.places?.[rawId]) ?? outdoor.name;
        return { kind: "place", id: anchored, label, action: "visit-place" };
      }
      if (team) {
        const inPlaces = Boolean(context?.places && Object.hasOwn(context.places, rawId));
        const label = placeLabelOf(context?.places?.[rawId]) ?? team.name;
        return { kind: inPlaces ? "place" : "group", id: anchored, label, action: "visit-place" };
      }
    }
    return undefined;
  }

  return { resolveActor, resolvePlace, resolveGroup, resolveTarget };
}

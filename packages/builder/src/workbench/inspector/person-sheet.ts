// Pure routing, metadata, and live summary helpers for the V33 Person docked sheet and tile-based Configure flow.
import {
  availableConnections,
  bodyLook,
  livesAt,
  memoryEntries,
  openingBank,
  personTitle,
  readBanking,
  traitsOf,
  worksAt,
  type Person,
  type Society,
} from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { agentMind, type InspectorTab } from "../shared/index.ts";
import type { AgentNeedsSnapshot } from "./agent-needs.ts";
import type { AgentPovSnapshot } from "./agent-pov.ts";
import { decisionState } from "./decision-state.ts";

// Following the clock names its time; a cut moment names itself, since the sheet's verdict holds its time.
const evidenceSubtitle = (person: string, first: string, society: string, time: string): string =>
  [first, society, decisionState(person).cutoff === undefined ? time : "Saved moment"].join(" · ");
const factTitle = (person: string): string => {
  const fact = decisionState(person).fact;
  return fact ? fact.source + " · " + fact.time : "Recorded fact";
};

export type PersonViewId =
  | "overview"
  | "mind"
  | "phone"
  | "needs"
  | "wallet"
  | "today"
  | "live"
  | "whatif"
  | "decision"
  | "known"
  | "decision-fact"
  | "decision-saved"
  | "configure"
  | "cfg-identity"
  | "cfg-personality"
  | "cfg-routine"
  | "cfg-memory"
  | "cfg-tools"
  | "cfg-relationships"
  | "cfg-appearance"
  | "cfg-model"
  | "cfg-preview";

export type ConfigureTileId =
  | "identity"
  | "personality"
  | "routine"
  | "memory"
  | "tools"
  | "relationships"
  | "appearance"
  | "model";

export interface ConfigureTileSpec {
  id: ConfigureTileId;
  view: PersonViewId;
  title: string;
  sub: string;
  icon: IconName;
  tab?: InspectorTab | undefined;
}

export interface PersonSheetHeaderMeta {
  title: string;
  subtitle: string;
  backTo: PersonViewId | null;
  backLabel: string;
}

export interface PersonPulseSummary {
  headline: string;
  subline: string;
  progressPercent: number;
  startLabel: string;
  endLabel: string;
  /** The home or workplace an end names, so the sheet links to it. */
  startId?: string | undefined;
  endId?: string | undefined;
}

/** Maps an InspectorTab value from app state into the corresponding V33 Person sheet view. */
export function personViewFromTab(tab: InspectorTab | undefined): PersonViewId {
  switch (tab) {
    case "live":
      return "live";
    case "phone":
      return "phone";
    case "talk":
      return "mind";
    case "memory":
      return "cfg-model";
    case "memories":
      return "cfg-memory";
    case "routine":
      return "cfg-routine";
    case "relations":
      return "cfg-relationships";
    case "look":
      return "cfg-appearance";
    case "tools":
      return "cfg-tools";
    default:
      return "overview";
  }
}

/** Returns the InspectorTab backing a V33 view, or undefined when the view is local to the sheet. */
export function tabForPersonView(view: PersonViewId): InspectorTab | undefined {
  switch (view) {
    case "overview":
    case "configure":
    case "needs":
    case "wallet":
    case "today":
    case "whatif":
    case "decision":
    case "known":
    case "decision-fact":
    case "decision-saved":
    case "cfg-identity":
    case "cfg-personality":
    case "cfg-preview":
      return "about";
    case "live":
      return "live";
    case "phone":
      return "phone";
    case "mind":
      return "talk";
    case "cfg-routine":
      return "routine";
    case "cfg-memory":
      return "memories";
    case "cfg-tools":
      return "tools";
    case "cfg-relationships":
      return "relations";
    case "cfg-appearance":
      return "look";
    case "cfg-model":
      return "memory";
  }
}

/** Returns the parent V33 sheet view for back navigation, or null at the root overview. */
export function parentViewOf(view: PersonViewId, person?: string): PersonViewId | null {
  if (view === "overview") return null;
  if (view.startsWith("cfg-")) return "configure";
  if (view === "decision-fact" || view === "decision-saved") return decisionState(person ?? "").origin === "own" ? "known" : "decision";
  return "overview";
}

export function firstNameOf(name: string): string {
  const first = name.trim().split(/\s+/u)[0];
  return first || name;
}

/** Builds header title, subtitle, and back button metadata for any V33 Person sheet view. */
export function personSheetMeta(
  view: PersonViewId,
  person: Person,
  society: Society,
  pov: Pick<AgentPovSnapshot, "place" | "time" | "live">,
): PersonSheetHeaderMeta {
  const first = firstNameOf(person.name);
  const role = personTitle(society, person) || "Agent";
  const backTo = parentViewOf(view, person.id);
  const backLabel = backTo === "configure" ? `Back to Configure ${first}`
    : backTo === "decision" || backTo === "known" ? "Back to evidence" : `Back to ${person.name}`;

  if (view === "overview") {
    // The design names where they are as a state: At work, At home, or the place they are in.
    const work = worksAt(society, person)?.name, home = livesAt(society, person)?.name;
    const where = !pov.live ? work || home || "" : !pov.place ? "On the move"
      : pov.place === work ? "At work" : pov.place === home ? "At home" : pov.place;
    const subtitle = [role, where].filter(Boolean).join(" · ");
    return { title: person.name, subtitle, backTo: null, backLabel: "" };
  }
  if (view === "configure") {
    return { title: `Configure ${first}`, subtitle: `Person · ${society.name}`, backTo, backLabel };
  }

  const labels: Record<Exclude<PersonViewId, "overview" | "configure">, [string, string]> = {
    mind: ["Mind now", `${first} · ${pov.time}`],
    phone: [`${first}'s phone`, pov.live ? "Live · Follows their screen" : "Browse · Start of day"],
    needs: ["Needs & vitals", `${first} · ${pov.time}`],
    wallet: ["Wallet & bank", `${first} · Finances`],
    today: ["Today & memories", `${first} · ${pov.time}`],
    live: ["Live activity", `${first} · ${pov.place || "In the city"}`],
    whatif: ["What if", `${first} · ${worksAt(society, person)?.name ?? "No workplace"} · Compare one change from now`],
    decision: ["What changed?", evidenceSubtitle(person.id, first, society.name, pov.time)],
    known: ["What changed?", evidenceSubtitle(person.id, first, society.name, pov.time)],
    "decision-fact": [factTitle(person.id), `${first} · ${society.name}`],
    "decision-saved": ["Moment saved", `${first} · ${society.name}`],
    "cfg-identity": ["Identity", `${first} · Edit profile`],
    "cfg-personality": ["Personality", `${first} · Edit profile`],
    "cfg-routine": ["Routine", `${first} · Day & schedule`],
    "cfg-memory": ["Memory", `${first} · Starting & learned`],
    "cfg-tools": ["Tools & items", `${first} · Equipment & access`],
    "cfg-relationships": ["Relationships", `${first} · Ties & context`],
    "cfg-appearance": ["Appearance", `${first} · Body & clothes`],
    "cfg-model": ["Decision model", `${first} · Mind & runtime`],
    "cfg-preview": ["Review profile", `${first} · Summary`],
  };

  const [title, subtitle] = labels[view];
  return { title, subtitle, backTo, backLabel };
}

/** Summarizes the most pressing live need for the compact Needs tile. */
export function needSummaryLabel(needs: Pick<AgentNeedsSnapshot, "energy" | "hunger" | "social" | "mood">): string {
  if (needs.hunger >= 68) return "Hungry";
  if (needs.energy <= 32) return "Tired";
  if (needs.social <= 30) return "Lonely";
  if (needs.mood <= 38) return "Tense";
  if (needs.mood >= 76 && needs.energy >= 60) return "Energized";
  return `Energy ${Math.round(needs.energy)}%`;
}

/** Summarizes live or opening wallet credits for the compact Wallet tile. */
export function walletSummaryLabel(
  society: Society,
  person: Person,
  pov: { needs: Pick<AgentNeedsSnapshot, "budget"> },
): string {
  if (pov.needs.budget !== undefined) return `${Math.round(pov.needs.budget)} credits`;
  const banking = readBanking(society);
  if (banking) return `${openingBank(person, banking).balance} credits`;
  const items = person.items?.length ?? 0;
  return items > 0 ? `${items} ${items === 1 ? "item" : "items"}` : "Bank & cash";
}

/** Computes the live activity pulse card state for the Person overview sheet. */
export function personPulseSummary(
  society: Society,
  person: Person,
  pov: Pick<AgentPovSnapshot, "activity" | "time" | "place" | "live" | "mood">,
): PersonPulseSummary {
  const headline = pov.activity || (person.goal ? person.goal : "Ready in the world");
  const where = pov.place || worksAt(society, person)?.name || livesAt(society, person)?.name || society.name;
  const subline = `${pov.time} · ${where}`;
  const [hoursStr, minsStr] = pov.time.split(":");
  const minute = (Number(hoursStr) || 9) * 60 + (Number(minsStr) || 0);
  const progressPercent = Math.max(6, Math.min(96, Math.round(((minute - 360) / 960) * 100)));
  const work = worksAt(society, person);
  const home = livesAt(society, person);
  // The rail runs from home to work, live or not, so both ends stay links; the mood has its own Mind and Needs tiles.
  const startLabel = home ? `Home: ${home.name}` : pov.live ? pov.mood : "Paused";
  const endLabel = work ? `Work: ${work.name}` : `${person.trips?.length ?? 0} trips`;
  return { headline, subline, progressPercent, startLabel, endLabel, startId: home?.id, endId: work?.id };
}

/** Where a person's drawn look comes from: their own choice, else the project whose skin and body mix dress them. */
export function lookSource(society: Society, person: Person): string {
  return person.bodyLook ? "Chosen for " + person.name : "Inherited from " + society.name;
}

/** Builds the 8 V33 Configure tiles with live summaries reflecting current persisted fields. */
export function configureTileSummaries(society: Society, person: Person): ConfigureTileSpec[] {
  const role = personTitle(society, person) || "Resident";
  const traits = traitsOf(person);
  const traitSummary = traits.length ? traits.slice(0, 2).join(" · ") : "Add traits";
  const work = worksAt(society, person);
  const tripCount = person.trips?.length ?? 0;
  const routineSub = tripCount > 0 ? `${tripCount} ${tripCount === 1 ? "trip" : "trips"}` : work ? `At ${work.name}` : "Daily schedule";
  const memCount = memoryEntries(person.seed ?? "").length;
  const memorySub = memCount > 0 ? `${memCount} starting ${memCount === 1 ? "note" : "notes"}` : "Memories & recall";
  const connections = availableConnections(society, person);
  const itemCount = person.items?.length ?? 0;
  const toolsSub = connections.length > 0
    ? `${connections.length} ${connections.length === 1 ? "server" : "servers"}`
    : itemCount > 0 ? `${itemCount} ${itemCount === 1 ? "item" : "items"}` : "Items & tools";
  const relCount = society.relations.filter((r) => r.from === person.id || r.to === person.id).length;
  const relSub = relCount > 0 ? `${relCount} ${relCount === 1 ? "tie" : "ties"}` : "Family & team";
  const lookSub = person.bodyLook ? bodyLook(person.bodyLook).name : person.appearance?.description ? "Custom look" : lookSource(society, person);
  const mind = agentMind(society, person);
  const modelSub = mind.body === "llm" ? (person.model ? `AI · ${person.model}` : "AI model") : "Mechanical";

  return [
    { id: "identity", view: "cfg-identity", title: "Identity", sub: role, icon: "person" },
    { id: "personality", view: "cfg-personality", title: "Personality", sub: traitSummary, icon: "vitals" },
    { id: "routine", view: "cfg-routine", title: "Routine", sub: routineSub, icon: "clock", tab: "routine" },
    { id: "memory", view: "cfg-memory", title: "Memory", sub: memorySub, icon: "memory", tab: "memories" },
    { id: "tools", view: "cfg-tools", title: "Tools", sub: toolsSub, icon: "layers", tab: "tools" },
    { id: "relationships", view: "cfg-relationships", title: "Relationships", sub: relSub, icon: "people", tab: "relations" },
    { id: "appearance", view: "cfg-appearance", title: "Appearance", sub: lookSub, icon: "shirt", tab: "look" },
    { id: "model", view: "cfg-model", title: "Decision model", sub: modelSub, icon: "nodes", tab: "memory" },
  ];
}

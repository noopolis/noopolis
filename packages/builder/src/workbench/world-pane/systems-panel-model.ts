// The V33 Systems overview panel as data (Design-Board v33 systems, services, intervene): the three roles, the
// services this project really holds and the interventions the world pane really offers. Nothing is invented: a
// board entry with no source in the project or the run is listed as unavailable with the reason, never faked.
import { parseDocument } from "yaml";
import { newsroomOf } from "./newsroom-model.ts";
import { cameraRoleIds, cameraCanView, forecastState, simulationSource, type Society, type SimWorld } from "@noopolis/model";

/** Window event that opens the Systems overview, sent by the Measure panel's Systems pill. */
export const OPEN_SYSTEMS_EVENT = "noopolis:open-systems";

import type { CameraPage } from "./camera-model.ts";

export type SystemsPanelPage = "overview" | "services" | "interventions" | CameraPage;

export interface PanelCard {
  id: string;
  name: string;
  detail: string;
  /** Why the card cannot open. A card without one opens. */
  unavailable?: string;
}

const WEATHER: Record<string, string> = {
  off: "Off", climate: "Climate", scripted: "Fixed sequence", weighted: "Random rain", native: "Custom forecast", today: "Today's weather",
};
const plural = (n: number, one: string, many = one + "s"): string => `${n} ${n === 1 ? one : many}`;

/** The weather mode the project's Simfile runs, in the words of the Weather settings. */
export function weatherSummary(project: Society): string {
  try {
    const world = parseDocument(simulationSource(project)).toJS() as SimWorld;
    return WEATHER[forecastState(project, world).mode ?? "off"] ?? "Off";
  } catch {
    return "Off";
  }
}

/** The role cards of the overview. Instruments opens the Measure library, Services and Interventions open pages. */
export function roleCards(): PanelCard[] {
  return [
    { id: "instruments", name: "Instruments", detail: "Observer · Measure what happens" },
    { id: "services", name: "Services", detail: "Residents · Weather, chat and memory" },
    { id: "interventions", name: "Interventions", detail: "Designer · Change the run" },
  ];
}

/** Services page: the weather office the run has, and the two board services this build has no model for. */
export function serviceCards(project: Society): { cards: PanelCard[]; facts: PanelCard[] } {
  const rooms = [...(project.networks ?? []), ...project.teams.flatMap((team) => team.networks ?? [])]
    .reduce((sum, network) => sum + (network.rooms?.length ?? 0), 0);
  const remembering = project.people.filter((person) => Boolean(person.mnemeId || person.memory?.length)).length;
  return {
    cards: [
      ...cameraCards(project),
      { id: "weather", name: "Weather office", detail: `${weatherSummary(project)} · Forecasts and comparison` },
      newsroomCard(project),
    ],
    facts: [
      { id: "rooms", name: "Chat rooms", detail: rooms ? plural(rooms, "room") : "None configured" },
      { id: "memory", name: "Agent memory", detail: remembering ? plural(remembering, "agent") + " linked" : "Standby" },
    ],
  };
}

/** Interventions page. `street` is whether the world pane has its Edit street control. */
export function interventionCards(street: boolean): { cards: PanelCard[]; actions: PanelCard[] } {
  return {
    cards: [
      { id: "broadcast", name: "TV bulletin", detail: "Insert a story into the evening news", unavailable: "A run cannot take a scheduled story yet" },
      { id: "message", name: "Phone message", detail: "Seed the building chat", unavailable: "A run cannot take a scheduled message yet" },
    ],
    actions: [
      { id: "edit-street", name: "Edit street", detail: "Change street sections while the simulation runs", ...(street ? {} : { unavailable: "This world has no street to edit" }) },
      { id: "edit-world", name: "Edit world", detail: "Add places, people and transit with the Build tools" },
    ],
  };
}

/** Police station, its Camera wall and Feed access, side by side so they are found together. */
export function cameraCards(project: Society): PanelCard[] {
  const service = project.cameras;
  if (!service) return [{ id: "station", name: "Police station", detail: "Set up · Watch cameras and manage who can" }];
  const live = service.cameras.filter((camera) => camera.active).length;
  const watchers = cameraRoleIds.filter((id) => cameraCanView(service, id)).length;
  return [
    { id: "station", name: "Police station", detail: `${plural(service.cameras.length, "camera")} · ${live} live` },
    { id: "feeds", name: "Camera wall", detail: `Simulated feeds · ${live} live` },
    { id: "access", name: "Feed access", detail: `${plural(watchers, "role")} can watch` },
  ];
}

/** The Newsroom card: the world's news organization, or why there is none. */
export function newsroomCard(project: Society): PanelCard {
  const room = newsroomOf(project);
  return room ? { id: "news", name: "Newsroom", detail: `${room.name} · Bulletins from the weather office` }
    : { id: "news", name: "Newsroom", detail: "Edit and distribute bulletins", unavailable: "No newsroom: no organization with editors or reporters" };
}

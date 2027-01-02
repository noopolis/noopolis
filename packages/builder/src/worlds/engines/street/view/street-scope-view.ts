// What the street view says about the place it shows: the heading, the line under it, the map's label
// and the breadcrumb back up the districts.
import { count } from "@noopolis/ui";
import { iconNode } from "../../../shared/view/index.ts";
import type { NavRoom } from "../../../shared/layout/index.ts";
import type { StreetBuilding, StreetSite } from "../layout/street-scene.ts";
import { cityDescription } from "./city-scope.ts";
import type { Landmark } from "./street-view-types.ts";

// A step of the breadcrumb: where it goes and what it is called.
export interface ScopeCrumb { id: string; name: string }

// The place the view shows, from a landmark down to a room.
export interface ScopeFocus {
  mark?: Landmark | undefined;
  room?: NavRoom | undefined;
  site?: StreetSite | undefined;
  target?: StreetBuilding | undefined;
  district?: { name: string } | null | undefined;
  projectName: string;
  // The buildings of the open district, or of the whole map.
  districtBuildings: readonly StreetBuilding[];
  classic: boolean;
  // The skin's word for a district ("regio" in Imperial Rome).
  districtWord?: string | undefined;
  // Live count of riders/people currently inside an open underground station.
  stationPeople?: number | undefined;
  // Everyone in the project, counted on the whole map: an agent with no building yet is still in the world.
  everyone?: number | undefined;
}

/** The place on an open floor: the home there in a house of flats (nobody's on an empty floor), else the building. */
export function placeOnFloor(id: string, building: Pick<StreetBuilding, "use"> & { unitSites: readonly Pick<StreetSite, "id" | "floor">[] } | undefined, floor: number): string {
  if (building?.use !== "apartments" || building.unitSites.length < 2) return id;
  return building.unitSites.find((unit) => unit.floor === floor)?.id ?? id + "/floor-" + (floor + 1);
}

export interface ScopeText { name: string; subtitle: string; label: string }

export function describeScope({ mark, room, site, target, district, projectName, districtBuildings, classic, districtWord = "neighborhood", stationPeople, everyone }: ScopeFocus): ScopeText {
  const roomName = room && "name" in room && typeof room.name === "string" ? room.name : undefined;
  const name = mark?.name || roomName || site?.name || target?.name || district?.name || projectName;
  const stack = target ?? site?.building;
  const summary = room ? [count(room.people.length, "agent"), "Floor " + (room.floor + 1)] : site && stack
    ? [count(site.members.length, site.kind === "house" ? "resident" : "agent"),
        stack.unitSites.length > 1 ? "Floor " + (site.floor + 1) : count(stack.plan.floors.length, "floor")]
    : [count(Math.max(district ? 0 : everyone ?? 0, new Set(districtBuildings.flatMap(p => p.members.map(person => person.id))).size), "agent"),
        count(districtBuildings.length, "place")];
  const visitSubtitle = target?.visit
    ? target.frame?.underground
      ? [target.visit, count(target.plan.floors.length, "level"), stationPeople && stationPeople > 0 ? count(stationPeople, "rider") : "No riders here"].join(" · ")
      : [target.visit, count(target.plan.floors.length, "floor"), "No agents here"].join(" · ")
    : "";
  const subtitle = mark ? (mark.detail || (mark.mode ? "Public transport" : "Agent location")) : target?.kind === "park" ? "Public park"
    : visitSubtitle || (classic
    ? cityDescription({ place: target, room, sectionPlaces: districtBuildings }) : summary.join(" · "));
  const label = mark ? name : target?.kind === "park" ? name + " paths and benches" : target ? name + " floor plan" :
    name + " city map. Choose a " + districtWord + " to explore or a building to look inside.";
  return { name, subtitle, label };
}

// Where the view says what it shows: its heading and the line under it, the map, the breadcrumb and the plan toggle.
export interface ScopeChrome { heading: HTMLElement; subtitle: Element | null; space: HTMLElement; breadcrumb: HTMLElement; planToggle: HTMLElement }

/** Shows a scope's text, the trail back up (hidden at the top) and what the plan toggle shows from above. */
export function showScope(chrome: ScopeChrome, text: ScopeText, top: boolean, trail: readonly ScopeCrumb[], planLabel: string): void {
  const { heading, subtitle, space, breadcrumb, planToggle } = chrome;
  heading.textContent = text.name;
  if (subtitle) subtitle.textContent = text.subtitle;
  space.setAttribute("aria-label", text.label);
  breadcrumb.hidden = top;
  renderBreadcrumb(breadcrumb, trail, text.name);
  if (planToggle.lastChild) planToggle.lastChild.textContent = planLabel;
  planToggle.setAttribute("aria-label", planLabel);
  planToggle.title = "Show the " + planLabel.toLowerCase() + " from above";
}

// The way back up, one button per step, and the current place last.
export function renderBreadcrumb(breadcrumb: HTMLElement, trail: readonly ScopeCrumb[], current: string): void {
  const steps = trail.map((step): Node => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset["cityGo"] = step.id;
    button.setAttribute("aria-label", "Back to " + step.name);
    button.textContent = step.name;
    return button;
  });
  const here = document.createElement("span");
  here.setAttribute("aria-current", "page");
  here.textContent = current;
  breadcrumb.replaceChildren(...[...steps, here].flatMap((step, i) => i ? [iconNode("right"), step] : [step]));
}

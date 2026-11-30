// What the street view says about the place it shows: the heading, the line under it, the map's label
// and the breadcrumb back up the districts.
import { count, drawIcons } from "../../../../ui/index.ts";
import { iconNode } from "../../../shared/view/icon-node.ts";
import type { NavRoom } from "../../../shared/layout/street-site-navigation.ts";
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
  // The skin's word for a district ("province" in the Roman Empire).
  districtWord?: string | undefined;
}

export interface ScopeText { name: string; subtitle: string; label: string }

export function describeScope({ mark, room, site, target, district, projectName, districtBuildings, classic, districtWord = "neighborhood" }: ScopeFocus): ScopeText {
  const roomName = room && "name" in room && typeof room.name === "string" ? room.name : undefined;
  const name = mark?.name || roomName || site?.name || target?.name || district?.name || projectName;
  const stack = target ?? site?.building;
  const summary = room ? [count(room.people.length, "agent"), "Floor " + (room.floor + 1)] : site && stack
    ? [count(site.members.length, site.kind === "house" ? "resident" : "agent"),
        stack.unitSites.length > 1 ? "Floor " + (site.floor + 1) : count(stack.plan.floors.length, "floor")]
    : [count(new Set(districtBuildings.flatMap(p => p.members.map(person => person.id))).size, "agent"),
        count(districtBuildings.length, "building")];
  const subtitle = mark ? (mark.detail || (mark.mode ? "Public transport" : "Agent location")) : target?.kind === "park" ? "Public park" : classic
    ? cityDescription({ place: target, room, sectionPlaces: districtBuildings }) : summary.join(" · ");
  const label = mark ? name : target?.kind === "park" ? name + " paths and benches" : target ? name + " floor plan" :
    name + " city map. Choose a " + districtWord + " to explore or a building to look inside.";
  return { name, subtitle, label };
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
  drawIcons(breadcrumb);
}

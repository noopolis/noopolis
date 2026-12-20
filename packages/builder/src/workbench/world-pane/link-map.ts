// A link to another world on this world's map (Design-Board v33 buildbridgedone): where the other city lies from this
// one's map origin, and the marks the world draws over its map while the Linked simulations sheet is open.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { incomingLink } from "../../simulation/live/index.ts";
import { cityCoordinates, type WorldLinkMarks } from "../../worlds/contract/index.ts";
import { linkWorlds, useWorldLinks } from "../shared/index.ts";
import { distanceText, linkDistance, linkMarks, type LinkStatus } from "./link-sheet-model.ts";

/** How far and which way the saved world `other` lies from `project`, as "577 km E"; undefined when either city has
 *  no place on the globe. */
export function linkWhere(project: Society, other: string | undefined): string | undefined {
  const world = other ? linkWorlds().find((each) => each.id === other) : undefined;
  const at = cityCoordinates(project), otherAt = world ? cityCoordinates(world) : null;
  return at && otherAt ? distanceText(linkDistance(at, otherAt)) : undefined;
}

/** Hands `show` the marks of `project`'s link while `open`, and null once it closes or the link goes. Only a link the
 *  receiver allows and nobody paused reads as delivering (the session's own `incomingLink`). */
export function useLinkMarks(project: Society, open: boolean, show: (marks: WorldLinkMarks | null) => void): void {
  const state = useWorldLinks();
  const link = open ? state.links.find((each) => each.source === project.id || each.target === project.id) : undefined;
  const sends = link?.source === project.id;
  const other = link && linkWorlds().find((world) => world.id === (sends ? link.target : link.source));
  const status: LinkStatus = link && incomingLink(state, link.target)?.id === link.id ? "active" : link?.state === "paused" ? "paused" : "pending";
  const marks = link && other ? linkMarks({ here: project.name, other: other.name, sends, every: link.every, status },
    cityCoordinates(project), cityCoordinates(other)) : null;
  const key = JSON.stringify(marks), latest = React.useRef(marks);
  latest.current = marks;
  React.useEffect(() => show(latest.current), [key, show]);
  React.useEffect(() => () => show(null), [show]);
}

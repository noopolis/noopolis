import type { Team } from "@noopolis/model";
import type { IconName } from "../../ui/index.ts";

const colourIcons: Readonly<Record<string, IconName>> = { blue: "code", coral: "pen", green: "compass", gold: "layers" };

// The icon a group shows: its kind, or for a plain team its colour.
export const groupIcon = (t: Pick<Team, "groupType" | "color">): IconName =>
  t.groupType === "Organization"
    ? "map"
    : t.groupType === "Household"
      ? "home"
      : t.groupType === "Circle"
        ? "people"
        : t.groupType === "Mind"
          ? "agent"
          : colourIcons[t.color] || "layers";

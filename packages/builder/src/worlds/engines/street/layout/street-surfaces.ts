// The colours each network surface paints. A skin picks a surface by id; the faces stay where the layout put them.
import type { NetworkSurface } from "@noopolis/model";

// A road deck and the marks on it: lane dashes on asphalt, joints between paving stones.
export interface RoadPaint { deck: string; marks: "lanes" | "joints" }
export const roadPaint: Readonly<Record<NetworkSurface, RoadPaint>> = {
  asphalt: { deck: "#747e81", marks: "lanes" },
  "stone-paving": { deck: "#baa689", marks: "joints" },
  concrete: { deck: "#8b908b", marks: "lanes" },
  "packed-earth": { deck: "#b49c78", marks: "joints" },
  ballast: { deck: "#858c82", marks: "lanes" },
  "cart-ruts": { deck: "#b9a283", marks: "joints" },
  canal: { deck: "#3d7d9a", marks: "lanes" },
};

// A footway strip and the crossing bars where it meets a road.
export interface FootPaint { walk: string; crossing: string; bay: string }
export const footPaint: Readonly<Record<NetworkSurface, FootPaint>> = {
  asphalt: { walk: "#a3a79f", crossing: "#e1dcc7", bay: "#cbc5ae" },
  "stone-paving": { walk: "#d6c29c", crossing: "#cbb48c", bay: "#a99a7e" },
  concrete: { walk: "#d2ceb7", crossing: "#e1dcc7", bay: "#cbc5ae" },
  "packed-earth": { walk: "#d9c39c", crossing: "#cbb48c", bay: "#a99a7e" },
  ballast: { walk: "#b3b5a8", crossing: "#e1dcc7", bay: "#cbc5ae" },
  "cart-ruts": { walk: "#cdb58f", crossing: "#cbb48c", bay: "#a99a7e" },
  canal: { walk: "#d2ceb7", crossing: "#e1dcc7", bay: "#cbc5ae" },
};

// A track's bed, sides, sleepers and rails. Cart ruts are a stone bed with two worn grooves; a canal is water.
export type TrackPaint = readonly [bed: string, sides: string, sleepers: string, rails: string];
const ballast = (train: boolean): TrackPaint => [train ? "#858c82" : "#949a8e", "#82887b", "#605c50", "#cbd0c4"];
export function trackPaint(surface: NetworkSurface, train: boolean): TrackPaint {
  if (surface === "canal") return ["#3d7d9a", "#6f7f5d", "#3d7d9a", "#5f9bb5"];
  if (surface === "cart-ruts" || surface === "stone-paving" || surface === "packed-earth")
    return [roadPaint[surface].deck, "#9c8466", roadPaint[surface].deck, "#6e5942"];
  return ballast(train);
}

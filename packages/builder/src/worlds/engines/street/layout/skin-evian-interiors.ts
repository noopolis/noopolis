// Interior finishes for Evian-les-Bains residential typologies: Belle Epoque villas, Savoyard townhouses
// and lakefront apartments.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export const evianInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  "belle-epoque-villa": {
    floors: {
      living: "#b68b5a",
      bedroom: "#bf9566",
      attic: "#9f7a52",
      kitchen: "#dcd6c8",
      wc: "#e8e4da",
      bath: "#e0dcd2",
      hall: "#b68b5a",
    },
    planks: "#8b643b",
    hall: ["#ece7db", "#4b5560"],
    tiles: "#f2eee4",
    beams: "#6b4c30",
  },
  "savoyard-townhouse": {
    floors: {
      living: "#9e7448",
      bedroom: "#a87e52",
      attic: "#8d6842",
      kitchen: "#c8beb0",
      wc: "#e2ddd2",
      bath: "#dad5c9",
      hall: "#9e7448",
    },
    planks: "#755231",
    hall: ["#e6e0d4", "#7b6c5c"],
    tiles: "#ece6da",
    beams: "#5a3e28",
  },
  "lakefront-apartments": {
    floors: {
      living: "#b0895c",
      bedroom: "#b99368",
      attic: "#9c7a54",
      kitchen: "#dad5ca",
      wc: "#e7e3da",
      bath: "#dfe0dc",
      hall: "#b0895c",
    },
    planks: "#86633d",
    hall: ["#eae5da", "#5a636c"],
    tiles: "#f0ece2",
    beams: "#6e5034",
  },
};

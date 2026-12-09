// The small society, live input and frame builder the sentiment tests share.
import { emptySociety, type Society } from "@noopolis/model";
import { enrichLiveFrame, recordLiveFrame } from "./agent-pov.ts";
import type { PovInput } from "./agent-pov-activity.ts";

export type FrameReply = Parameters<typeof recordLiveFrame>[0];

export function makeSociety(): Society {
  const s = emptySociety("Sentiment Test");
  const baseTeam = { parentId: null, color: "blue", description: "", mode: "flat", dynamics: "" };
  s.teams.push(
    { ...baseTeam, id: "home-1", name: "Home", groupType: "Household", buildingUse: "house", mapSymbol: "house" },
    { ...baseTeam, id: "work-1", name: "Office", groupType: "Team", buildingUse: "office", mapSymbol: "office" },
    { ...baseTeam, id: "cafe-1", name: "Cafe", groupType: "Team", buildingUse: "cafe", mapSymbol: "office" },
  );
  const basePerson = { story: "", goal: "", instructions: "", tools: [] };
  s.people.push(
    { ...basePerson, id: "alice", name: "Alice", role: "Analyst", teamIds: ["home-1", "work-1"] },
    { ...basePerson, id: "bob", name: "Bob", role: "Designer", teamIds: ["home-1", "work-1"] },
    { ...basePerson, id: "cara", name: "Cara", role: "Curator", teamIds: ["home-1", "work-1"] },
  );
  return s;
}

export const povInput: PovInput = {
  places: { "home-1": { label: "Home" }, "work-1": { label: "Office" }, "cafe-1": { label: "Cafe" } },
  settings: { startMinute: 540, anchors: { "home-1": "home-1", "work-1": "work-1", "cafe-1": "cafe-1" } },
};

export function makeReply(
  project: Society,
  tick: number,
  minute: number,
  agents: FrameReply["frame"]["agents"],
  extra?: Partial<Pick<FrameReply, "events" | "messages" | "sought">> & { rain?: number },
): FrameReply {
  const rain = extra?.rain ?? 0;
  const baseFrame: FrameReply["frame"] = {
    tick,
    loop: 0,
    localMinute: minute,
    daylight: { minute, light: minute >= 390 && minute < 1260 ? 0.9 : 0.15, phase: minute >= 390 && minute < 1260 ? "day" : "night" },
    weather: { rain, sun: Math.max(0, 0.7 - rain), cloud: rain, wind: 0.1, wet: rain, fog: 0, direction: 0 },
    agents,
  };
  const enriched = enrichLiveFrame(project, baseFrame, povInput.settings.anchors);
  return {
    type: "frame",
    frame: enriched,
    simTime: tick * 5,
    localMinute: minute,
    events: extra?.events ?? [],
    messages: extra?.messages ?? [],
    actResults: [],
    done: false,
    warnings: [],
    ...(extra?.sought ? { sought: true } : {}),
  };
}

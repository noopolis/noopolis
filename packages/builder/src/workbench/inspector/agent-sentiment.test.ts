import assert from "node:assert/strict";
import { beforeEach, test } from "vitest";
import { emptySociety, type Society } from "@noopolis/model";
import { enrichLiveFrame, recordLiveFrame, resetAgentPov, type PovInput } from "./agent-pov.ts";

type FrameReply = Parameters<typeof recordLiveFrame>[0];

function makeSociety(): Society {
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
  );
  return s;
}

const povInput: PovInput = {
  places: { "home-1": { label: "Home" }, "work-1": { label: "Office" }, "cafe-1": { label: "Cafe" } },
  settings: { startMinute: 540, anchors: { "home-1": "home-1", "work-1": "work-1", "cafe-1": "cafe-1" } },
};

function makeReply(
  project: Society,
  tick: number,
  minute: number,
  agents: FrameReply["frame"]["agents"],
  extra?: Partial<Pick<FrameReply, "events" | "messages" | "sought">>,
): FrameReply {
  const baseFrame: FrameReply["frame"] = {
    tick,
    loop: 0,
    localMinute: minute,
    daylight: { minute, light: 0.9, phase: "day" },
    weather: { rain: 0, sun: 0.6, cloud: 0.1, wind: 0.1, wet: 0, fog: 0, direction: 0 },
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

beforeEach(() => {
  resetAgentPov();
});

test("recordLiveFrame attaches sentiments for long tram wait, party trip, conversation, buying and late arrival, and skips crowd members", () => {
  const society = makeSociety();

  // 3 ticks waiting for a tram -> annoyed; crowd member gets no sentiment.
  for (let tick = 1; tick <= 3; tick++) {
    const reply = makeReply(society, tick, 540 + tick, [
      { id: "alice", from: "home-1", to: "work-1", progress: 0.2, mode: "tram", stage: "waiting", service: "tram-2" },
      { id: "bob", place: "work-1" },
      { id: "commuters.99", from: "home-1", to: "work-1", progress: 0.2, mode: "tram", stage: "waiting" },
    ]);
    recordLiveFrame(reply, society, povInput);
    if (tick === 3) {
      assert.equal(reply.frame.sentiments?.["alice"]?.sentiment, "annoyed");
      assert.equal(reply.frame.sentiments?.["alice"]?.visible, true);
      assert.equal(reply.frame.sentiments?.["commuters.99"], undefined);
    }
  }

  // Arriving late at work (09:20 = minute 560) -> doubtful.
  const lateReply = makeReply(
    society,
    4,
    560,
    [{ id: "alice", place: "work-1" }, { id: "bob", place: "work-1" }],
    { events: [{ kind: "presence.arrived", actor: "alice", target: "work-1", payload: { place: "work-1" } }] },
  );
  recordLiveFrame(lateReply, society, povInput);
  assert.equal(lateReply.frame.sentiments?.["alice"]?.sentiment, "doubtful");
  assert.equal(lateReply.frame.sentiments?.["alice"]?.visible, true);

  // Party trip together -> love.
  const partyReply = makeReply(society, 5, 570, [
    { id: "alice", from: "work-1", to: "cafe-1", progress: 0.4, mode: "walk", group: "party#1" },
    { id: "bob", from: "work-1", to: "cafe-1", progress: 0.4, mode: "walk", group: "party#1" },
  ]);
  recordLiveFrame(partyReply, society, povInput);
  assert.equal(partyReply.frame.sentiments?.["alice"]?.sentiment, "love");
  assert.equal(partyReply.frame.sentiments?.["bob"]?.sentiment, "love");

  // Buying at cafe (spending credits from work -> cafe) -> excited.
  const buyReply = makeReply(society, 6, 575, [
    { id: "alice", place: "cafe-1" },
    { id: "bob", place: "work-1" },
  ]);
  recordLiveFrame(buyReply, society, povInput);
  assert.equal(buyReply.frame.sentiments?.["alice"]?.sentiment, "excited");

  // Conversation via delivered message -> happy or love (both warm/positive).
  const talkReply = makeReply(
    society,
    7,
    600,
    [{ id: "alice", place: "work-1" }, { id: "bob", place: "work-1" }],
    { messages: [{ from: "bob", text: "Morning check-in!", status: "delivered" }] },
  );
  recordLiveFrame(talkReply, society, povInput);
  assert.ok(
    talkReply.frame.sentiments?.["bob"]?.sentiment === "happy" || talkReply.frame.sentiments?.["bob"]?.sentiment === "love",
    `expected happy/love on conversation, got ${talkReply.frame.sentiments?.["bob"]?.sentiment}`,
  );
});

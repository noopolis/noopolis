import assert from "node:assert/strict";
import { beforeEach, test } from "vitest";
import { tokyoSociety } from "../../simulation/cities/index.ts";
import { getAllAgentVitals } from "./agent-needs.ts";
import { enrichLiveFrame, recordLiveFrame, resetAgentPov } from "./agent-pov.ts";
import type { PovInput } from "./agent-pov-activity.ts";
import { recordAgentSentiments, resetAgentSentiments } from "./agent-sentiment.ts";
import { makeSociety, povInput, makeReply, type FrameReply } from "./agent-sentiment-test-support.ts";

beforeEach(() => {
  resetAgentPov();
  resetAgentSentiments();
});

test("recordLiveFrame maps real events and excludes crowd members without vitals", () => {
  const society = makeSociety();

  for (let tick = 1; tick <= 3; tick++) {
    const reply = makeReply(society, tick, 540 + tick, [
      { id: "alice", from: "home-1", to: "work-1", progress: 0.2, mode: "tram", stage: "waiting", service: "tram-2" },
      { id: "bob", place: "work-1" },
      { id: "commuters.99", from: "home-1", to: "work-1", progress: 0.2, mode: "tram", stage: "waiting" },
    ]);
    recordLiveFrame(reply, society, povInput);
    if (tick === 3) {
      assert.equal(reply.frame.sentiments?.["alice"]?.sentiment, "annoyed");
      assert.equal(reply.frame.sentiments?.["commuters.99"], undefined);
    }
  }

  // Arriving late at work (09:20 = minute 560) -> doubtful.
  const lateReply = makeReply(
    society, 4, 560,
    [{ id: "alice", place: "work-1" }, { id: "bob", place: "work-1" }],
    { events: [{ kind: "presence.arrived", actor: "alice", target: "work-1", payload: { place: "work-1" } }] },
  );
  recordLiveFrame(lateReply, society, povInput);
  assert.equal(lateReply.frame.sentiments?.["alice"]?.sentiment, "doubtful");

  // Party trip together -> love.
  const partyReply = makeReply(society, 5, 570, [
    { id: "alice", from: "work-1", to: "cafe-1", progress: 0.4, mode: "walk", group: "party#1" },
    { id: "bob", from: "work-1", to: "cafe-1", progress: 0.4, mode: "walk", group: "party#1" },
  ]);
  recordLiveFrame(partyReply, society, povInput);
  assert.equal(partyReply.frame.sentiments?.["alice"]?.sentiment, "love");
  assert.equal(partyReply.frame.sentiments?.["bob"]?.sentiment, "love");

  // Buying at cafe (real liveSpend delta) -> excited.
  const buyReply = makeReply(society, 6, 575, [
    { id: "alice", place: "cafe-1" },
    { id: "bob", place: "work-1" },
  ]);
  recordLiveFrame(buyReply, society, povInput);
  assert.equal(buyReply.frame.sentiments?.["alice"]?.sentiment, "excited");
});

test("no synthetic mass triggers: midnight 00:00 rollover, 05:00-06:30 sleep, placeless messages, and rain stagger", () => {
  const society = makeSociety();

  // 1. Midnight 00:00 rollover: dayIndex +10 & earned/spent reset must NEVER fire "Earned credits".
  const beforeMidnight = makeReply(society, 10, 1439, [
    { id: "alice", place: "home-1" }, { id: "bob", place: "home-1" }, { id: "cara", place: "home-1" },
  ]);
  recordLiveFrame(beforeMidnight, society, povInput);
  const atMidnight = makeReply(society, 11, 1440, [
    { id: "alice", place: "home-1" }, { id: "bob", place: "home-1" }, { id: "cara", place: "home-1" },
  ]);
  recordLiveFrame(atMidnight, society, povInput);
  for (const p of society.people) {
    assert.notEqual(atMidnight.frame.sentiments?.[p.id]?.reason, "Earned credits", `${p.id} must not earn at midnight`);
    assert.notEqual(atMidnight.frame.sentiments?.[p.id]?.sentiment, "excited", `${p.id} must not be excited asleep at midnight`);
  }

  // 2. Early morning 05:00-06:25 in bed: high circadian energy + home bonus must NOT fire excited.
  resetAgentPov();
  for (let m = 300; m <= 385; m += 15) {
    const r = makeReply(society, m - 299, m, [
      { id: "alice", place: "home-1" }, { id: "bob", place: "home-1" }, { id: "cara", place: "home-1" },
    ]);
    recordLiveFrame(r, society, povInput);
    for (const p of society.people) {
      assert.notEqual(r.frame.sentiments?.[p.id]?.sentiment, "excited", `${p.id} asleep at minute ${m} must not be excited`);
    }
  }

  // 3. Messages without sender.place must only mark real participants, never bystanders.
  resetAgentPov();
  const msgReply = makeReply(
    society, 1, 600,
    [
      { id: "alice", from: "home-1", to: "work-1", progress: 0.4, mode: "walk" },
      { id: "bob", place: "work-1" },
      { id: "cara", place: "home-1" },
    ],
    { messages: [{ from: "alice", text: "On my way!", status: "delivered" }] },
  );
  recordLiveFrame(msgReply, society, povInput);
  assert.equal(msgReply.frame.sentiments?.["alice"]?.reason, "Conversation");
  assert.notEqual(msgReply.frame.sentiments?.["bob"]?.reason, "Conversation");
  assert.notEqual(msgReply.frame.sentiments?.["cara"]?.reason, "Conversation");

  // 4. Rain staggers across unsheltered commuters: tick 1 of rain fires 0 annoyed.
  resetAgentPov();
  const rainReply1 = makeReply(
    society, 1, 620,
    [
      { id: "alice", from: "home-1", to: "work-1", progress: 0.3, mode: "walk" },
      { id: "bob", from: "home-1", to: "work-1", progress: 0.5, mode: "walk" },
      { id: "cara", from: "home-1", to: "work-1", progress: 0.7, mode: "walk" },
    ],
    { rain: 0.45 },
  );
  recordLiveFrame(rainReply1, society, povInput);
  for (const p of society.people) {
    assert.notEqual(rainReply1.frame.sentiments?.[p.id]?.sentiment, "annoyed", `${p.id} must not flip annoyed on tick 1 of rain`);
  }
});

test("fares are not purchases, pupils never earn at school, and earnings require real work events", () => {
  const society = makeSociety();
  society.teams.push({
    parentId: null, color: "green", description: "", mode: "flat", dynamics: "",
    id: "school-1", name: "Primary School", groupType: "Organization", mapSymbol: "school",
  });
  society.people.push({
    story: "", goal: "", instructions: "", tools: [],
    id: "yara", name: "Yara", role: "Pupil", householdRole: "child", teamIds: ["home-1", "school-1"],
  });
  const input: PovInput = {
    places: { ...povInput.places, "school-1": { label: "Primary School" } },
    settings: { startMinute: 480, anchors: { ...povInput.settings.anchors, "school-1": "school-1" } },
  };
  const makeSchoolReply = (
    tick: number,
    minute: number,
    agents: FrameReply["frame"]["agents"],
    events: FrameReply["events"] = [],
  ): FrameReply => {
    const baseFrame: FrameReply["frame"] = {
      tick, loop: 0, localMinute: minute,
      daylight: { minute, light: 0.9, phase: "day" },
      weather: { rain: 0, sun: 0.7, cloud: 0.1, wind: 0.1, wet: 0, fog: 0, direction: 0 },
      agents,
    };
    return {
      type: "frame",
      frame: enrichLiveFrame(society, baseFrame, input.settings.anchors),
      simTime: tick * 5,
      localMinute: minute,
      events,
      messages: [],
      actResults: [],
      done: false,
      warnings: [],
    };
  };

  // Start at home, then board a bus: neither commuter nor pupil should fire "Bought something".
  recordLiveFrame(
    makeSchoolReply(1, 520, [
      { id: "bob", place: "home-1" },
      { id: "cara", place: "work-1" },
      { id: "yara", place: "home-1" },
    ]),
    society,
    input,
  );
  const onBus = makeSchoolReply(2, 525, [
    { id: "bob", from: "home-1", to: "work-1", progress: 0.3, mode: "Bus" },
    { id: "cara", place: "work-1" },
    { id: "yara", from: "home-1", to: "school-1", progress: 0.3, mode: "Bus" },
  ]);
  recordLiveFrame(onBus, society, input);
  assert.notEqual(onBus.frame.sentiments?.["bob"]?.reason, "Bought something", "commuter bus fare must not fire Bought something");
  assert.notEqual(onBus.frame.sentiments?.["yara"]?.reason, "Bought something", "pupil bus fare must not fire Bought something");

  // Arrive at office and school during daytime: neither should fire "Earned credits" from arrival alone.
  const arrived = makeSchoolReply(
    3, 535,
    [
      { id: "bob", place: "work-1" },
      { id: "cara", place: "work-1" },
      { id: "yara", place: "school-1" },
      { id: "alice", place: "school-1" },
    ],
    [
      { kind: "presence.arrived", actor: "bob", target: "work-1", payload: { place: "work-1" } },
      { kind: "presence.arrived", actor: "yara", target: "school-1", payload: { place: "school-1" } },
    ],
  );
  recordLiveFrame(arrived, society, input);
  assert.notEqual(arrived.frame.sentiments?.["bob"]?.reason, "Earned credits", "arriving at work alone must not fire Earned credits");
  assert.notEqual(arrived.frame.sentiments?.["yara"]?.reason, "Earned credits", "pupil arriving at school must not fire Earned credits");

  // Only a real work event fires "Earned credits" for a working adult, and never for a pupil.
  const worked = makeSchoolReply(
    4, 540,
    [
      { id: "bob", place: "work-1" },
      { id: "cara", place: "work-1" },
      { id: "yara", place: "school-1" },
      { id: "alice", place: "school-1" },
    ],
    [
      { kind: "work.completed", actor: "bob", target: "work-1", payload: { place: "work-1" } },
      { kind: "work.completed", actor: "yara", target: "school-1", payload: { place: "school-1" } },
    ],
  );
  recordLiveFrame(worked, society, input);
  assert.equal(worked.frame.sentiments?.["bob"]?.sentiment, "excited");
  assert.equal(worked.frame.sentiments?.["bob"]?.reason, "Earned credits");
  assert.notEqual(worked.frame.sentiments?.["yara"]?.reason, "Earned credits", "pupils do not earn credits");
});

test("waking at home between 06:30 and 07:00 does not trigger a wave of High energy and mood", () => {
  const society = tokyoSociety();
  resetAgentSentiments();
  const homeOf = new Map<string, string>();
  for (const p of society.people) homeOf.set(p.id, p.teamIds[0] ?? society.teams[0]!.id);

  let excitedHighEnergy = 0;
  let totalVisible = 0;
  for (let m = 360; m <= 420; m += 2) {
    const tick = m * 12;
    const agents = society.people.map((p) => ({ id: p.id, place: homeOf.get(p.id)! }));
    const weather = { rain: 0, sun: 0.7, cloud: 0.1, wind: 0.1, wet: 0, fog: 0, direction: 0 };
    const vitals = getAllAgentVitals(society, { tick, localMinute: m, daylight: { minute: m }, weather, agents });
    const sentiments = recordAgentSentiments(
      society,
      { tick, minute: m, minutesPerTick: 1 / 12, weather, agents, events: [], messages: [] },
      vitals,
      new Map(),
    );
    for (const p of society.people) {
      const s = sentiments[p.id];
      if (!s || !s.visible) continue;
      totalVisible++;
      if (s.sentiment === "excited" && s.reason === "High energy and mood") excitedHighEnergy++;
    }
  }
  const share = totalVisible > 0 ? excitedHighEnergy / totalVisible : 0;
  assert.ok(
    excitedHighEnergy <= Math.ceil(society.people.length * 0.2),
    `expected waking Tokyo residents not to flood High energy and mood (got ${excitedHighEnergy}/${totalVisible}, ${(share * 100).toFixed(1)}%)`,
  );
});

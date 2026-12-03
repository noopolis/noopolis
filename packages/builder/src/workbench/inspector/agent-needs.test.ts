import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person, Society } from "@noopolis/model";
import {
  createAgentNeedsState,
  evaluateAgentUtility,
  stepAgentNeeds,
  type AgentNeedsContext,
} from "./agent-needs.ts";
import { getAgentPov, recordLiveFrame, resetAgentPov, type PovInput } from "./agent-pov.ts";

const baseCtx = (overrides: Partial<AgentNeedsContext> = {}): AgentNeedsContext => ({
  minute: 600,
  weather: { rain: 0, sun: 0.7, wet: 0, wind: 0.1, cloud: 0.1, direction: 0 },
  placeId: "newsroom",
  placeLabel: "Newsroom",
  nearbyCount: 0,
  waitTicks: 0,
  waitingTransit: false,
  inTransit: false,
  mode: "At place",
  ...overrides,
});

test("createAgentNeedsState is deterministic and stays within bounds", () => {
  const a = createAgentNeedsState("pica-4", 540);
  const b = createAgentNeedsState("pica-4", 540);
  assert.deepEqual(a, b);
  assert.ok(a.energy >= 0 && a.energy <= 100);
  assert.ok(a.hunger >= 0 && a.hunger <= 100);
  assert.ok(a.social >= 0 && a.social <= 100);
  assert.ok(a.mood >= 0 && a.mood <= 100);
  assert.ok(a.budget >= 0);
});

test("energy drains during work and commuting, then recharges faster at home while sleeping", () => {
  let state = createAgentNeedsState("worker-1", 540, { energy: 60, hunger: 20, social: 60, mood: 70, budget: 50 });

  // Commuting on foot drains energy faster than desk work.
  const walkStep = stepAgentNeeds(state, baseCtx({ inTransit: true, mode: "Walk", placeLabel: "Street" }));
  assert.ok(walkStep.state.energy < state.energy);
  const walkDrain = state.energy - walkStep.state.energy;

  const workStep = stepAgentNeeds(state, baseCtx({ placeLabel: "Newsroom" }));
  const workDrain = state.energy - workStep.state.energy;
  assert.ok(walkDrain > workDrain);

  // Recharging at home during daytime vs night sleeping.
  state = { ...walkStep.state, energy: 40 };
  const dayHome = stepAgentNeeds(state, baseCtx({ minute: 900, placeId: "home", placeLabel: "Home Apartment" }));
  const nightHome = stepAgentNeeds(state, baseCtx({ minute: 1380, placeId: "home", placeLabel: "Home Apartment" }));
  assert.ok(dayHome.state.energy > state.energy);
  assert.ok(nightHome.state.energy > dayHome.state.energy);
});

test("hunger rises over time and is satisfied at a cafe with credit spend or at home for free", () => {
  const state = createAgentNeedsState("eater-1", 720, { energy: 70, hunger: 65, social: 60, mood: 65, budget: 40 });

  // Working raises hunger.
  const working = stepAgentNeeds(state, baseCtx({ minute: 720, placeLabel: "Newsroom" }));
  assert.ok(working.state.hunger > state.hunger);

  // Visiting a cafe satisfies hunger, spends 6 cr, and boosts mood.
  const cafe = stepAgentNeeds(working.state, baseCtx({ minute: 730, placeId: "cafe-1", placeLabel: "Corner Cafe" }));
  assert.equal(cafe.mealSatisfied, true);
  assert.ok(cafe.state.hunger < working.state.hunger);
  assert.equal(cafe.budgetDelta, -6);
  assert.equal(cafe.state.budget, working.state.budget - 6);
  assert.ok(cafe.state.mood > working.state.mood);

  // Eating at home satisfies hunger without spending credits.
  const hungryAtHome = createAgentNeedsState("eater-2", 1140, { hunger: 70, budget: 20 });
  const homeMeal = stepAgentNeeds(hungryAtHome, baseCtx({ minute: 1140, placeId: "home-1", placeLabel: "Home Kitchen" }));
  assert.equal(homeMeal.mealSatisfied, true);
  assert.ok(homeMeal.state.hunger < hungryAtHome.hunger);
  assert.equal(homeMeal.budgetDelta, 0);
  assert.equal(homeMeal.state.budget, 20);
});

test("rain exposure drops mood and Utility AI prioritizes indoor shelter", () => {
  const initial = createAgentNeedsState("walker-1", 560, { energy: 75, hunger: 30, social: 65, mood: 74, budget: 50 });

  const rainyStep = stepAgentNeeds(
    initial,
    baseCtx({
      minute: 560,
      weather: { weather_rain: 0.75, weather_sun: 0.1, temperature: 11 },
      inTransit: true,
      mode: "Walk",
      placeLabel: "Harbor Ave",
    }),
  );

  assert.equal(rainyStep.exposedToRain, true);
  assert.ok(rainyStep.state.mood < initial.mood - 4);

  const evalResult = evaluateAgentUtility(rainyStep.state, {
    minute: 560,
    exposedToRain: true,
    rain: 0.75,
    waitingTransit: false,
    nearbyCount: 0,
    goal: "File the morning edition",
  });
  assert.equal(evalResult.top.id, "seek_shelter");
  assert.match(evalResult.top.desire, /indoor shelter/i);
});

test("budget earns during work shifts and spends on transit fares and shopping", () => {
  let state = createAgentNeedsState("earner-1", 600, { energy: 80, hunger: 20, social: 60, mood: 70, budget: 40 });

  // Boarding a bus spends 3 cr once per trip.
  const bus1 = stepAgentNeeds(
    state,
    baseCtx({
      inTransit: true,
      mode: "Bus",
      agent: { id: "earner-1", from: "home", to: "newsroom", mode: "Bus", progress: 0.2 },
    }),
  );
  assert.equal(bus1.budgetDelta, -3);
  assert.equal(bus1.state.budget, 37);

  // Staying on the same bus trip does not double-charge.
  const bus2 = stepAgentNeeds(
    bus1.state,
    baseCtx({
      inTransit: true,
      mode: "Bus",
      agent: { id: "earner-1", from: "home", to: "newsroom", mode: "Bus", progress: 0.6 },
    }),
  );
  assert.equal(bus2.budgetDelta, 0);
  assert.equal(bus2.state.budget, 37);

  // Three ticks at work earn +4 cr.
  state = bus2.state;
  let earned = 0;
  for (let i = 0; i < 3; i++) {
    const step = stepAgentNeeds(state, baseCtx({ minute: 620 + i, placeId: "office", placeLabel: "Newsroom" }));
    state = step.state;
    earned += step.budgetDelta;
  }
  assert.equal(earned, 4);
  assert.equal(state.budget, 41);
  assert.equal(state.earnedToday, 4);
  assert.equal(state.spentToday, 3);
});

test("evaluateAgentUtility picks hunger, rest, social and goal appropriately", () => {
  const hungry = evaluateAgentUtility(
    createAgentNeedsState("u1", 750, { energy: 70, hunger: 86, social: 65, mood: 60, budget: 42 }),
    { minute: 750, exposedToRain: false, rain: 0, waitingTransit: false, nearbyCount: 0, goal: "Edit copy" },
  );
  assert.equal(hungry.top.id, "eat_meal");
  assert.match(hungry.top.desire, /lunch.*42 cr/i);

  const tired = evaluateAgentUtility(
    createAgentNeedsState("u2", 1020, { energy: 18, hunger: 30, social: 65, mood: 55, budget: 40 }),
    { minute: 1020, exposedToRain: false, rain: 0, waitingTransit: false, nearbyCount: 0, goal: "Edit copy" },
  );
  assert.equal(tired.top.id, "rest_home");
  assert.match(tired.top.desire, /rest.*18%/i);

  const lonely = evaluateAgentUtility(
    createAgentNeedsState("u3", 660, { energy: 75, hunger: 25, social: 14, mood: 58, budget: 40 }),
    { minute: 660, exposedToRain: false, rain: 0, waitingTransit: false, nearbyCount: 0, goal: "Edit copy" },
  );
  assert.equal(lonely.top.id, "socialize");
  assert.match(lonely.top.desire, /colleague/i);

  const steady = evaluateAgentUtility(
    createAgentNeedsState("u4", 600, { energy: 82, hunger: 20, social: 74, mood: 80, budget: 55 }),
    { minute: 600, exposedToRain: false, rain: 0, waitingTransit: false, nearbyCount: 1, goal: "File the front page" },
  );
  assert.equal(steady.top.id, "pursue_goal");
  assert.equal(steady.top.desire, "File the front page");
});

test("agent-pov integrates needs, utility desire and budget events from live frames", () => {
  resetAgentPov();
  const pica: Person = {
    id: "pica-4",
    name: "Pica-4",
    role: "Editor",
    story: "",
    goal: "Ship the evening paper",
    instructions: "",
    teamIds: [],
    tools: [],
  };
  const society: Society = {
    id: "newsroom-live",
    name: "Newsroom",
    description: "",
    teams: [],
    people: [pica],
    relations: [],
  };
  const input: PovInput = {
    places: { street: { label: "Harbor Walk" }, desk: { label: "Newsroom" } },
    settings: { roadLabels: {} },
  };

  recordLiveFrame(
    {
      type: "frame",
      simTime: 60,
      localMinute: 600,
      frame: {
        tick: 1,
        loop: 0,
        weather: { cloud: 0.9, rain: 0.7, wet: 0.8, sun: 0.1, wind: 0.4, direction: 0 },
        agents: [{ id: "pica-4", place: "street", from: "street", to: "desk", mode: "Walk", progress: 0.3 }],
      },
      events: [],
      messages: [],
      actResults: [],
      done: false,
      warnings: [],
    },
    society,
    input,
  );

  const pov = getAgentPov(society, pica);
  assert.equal(pov.utility.id, "seek_shelter");
  assert.match(pov.desire, /indoor shelter/i);
  assert.ok(pov.feed.some((e) => e.kind === "thought" && /rain/i.test(e.text)));
  assert.ok(pov.needs.budget >= 0);
});

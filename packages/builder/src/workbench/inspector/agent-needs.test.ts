import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields, type Person, type Society } from "@noopolis/model";
import { bodyIdFor, computeBodyNeeds, declaredNeeds, evaluateAgentUtility, getAllAgentVitals, getSocietyEconomySummary, hasMonetaryBudget, type BodyNeedsInput } from "./agent-needs.ts";
import { classifyPlace } from "./agent-needs-places.ts";
import { getAgentPov, recordLiveFrame, resetAgentPov } from "./agent-pov.ts";
import { type PovInput } from "./agent-pov-activity.ts";

const makePerson = (id: string, name: string, teamIds: string[], goal = ""): Person => ({
  id, name, role: "Agent", story: "", goal, instructions: "", teamIds, tools: [],
});

const baseInput = (overrides: Partial<BodyNeedsInput> = {}): BodyNeedsInput => ({
  bodyId: "pica-4",
  tick: 10,
  minute: 600,
  weather: { rain: 0, sun: 0.7, wet: 0, wind: 0.1, cloud: 0.1, direction: 0 },
  nearbyCount: 0,
  waitingTransit: false,
  inTransit: false,
  mode: "At place",
  ...overrides,
});

test("computeBodyNeeds is deterministic, bounded, and omits budget when non-monetary", () => {
  const a = computeBodyNeeds(baseInput({ bodyId: "pica-4", tick: 5, minute: 540 }));
  const b = computeBodyNeeds(baseInput({ bodyId: "pica-4", tick: 5, minute: 540 }));
  assert.deepEqual(a, b);
  assert.equal(a.bodyId, "pica-4");
  assert.equal(a.entries.length, 4);
  for (const entry of a.entries) assert.ok(entry.value >= 0 && entry.value <= 100);
  assert.ok(typeof a.budget === "number" && a.budget >= 0);

  const nonMonetary = computeBodyNeeds(baseInput({ bodyId: "pica-4", tick: 5, minute: 540, monetary: false }));
  assert.equal(nonMonetary.budget, undefined);
  assert.equal(nonMonetary.wallet, undefined);
  assert.equal(nonMonetary.dailyAllowance, undefined);
});

test("seek determinism: jumping forward or backward to 18:30 produces identical vitals and budget", () => {
  resetAgentPov();
  const home = { ...teamFields("h-1", "Canal House"), groupType: "Household", mapSymbol: "house" };
  const work = { ...teamFields("w-1", "Press Works"), groupType: "Organization", mapSymbol: "office", buildingUse: "press" };
  const mara = makePerson("mara", "Pica-4", ["h-1", "w-1"], "Ship the evening paper");
  const kit = makePerson("kit", "Spool-8", ["h-1", "w-1"], "Run the press");
  const society: Society = { id: "seek-city", name: "Seek City", description: "", teams: [home, work], people: [mara, kit], relations: [] };
  const input: PovInput = { places: { "h-1": { label: "Canal House" }, "w-1": { label: "Press Works" } }, settings: { roadLabels: {} } };

  const makeReply = (tick: number, localMinute: number, place: string, sought = false) => ({
    type: "frame" as const,
    simTime: tick * 60,
    localMinute,
    sought,
    frame: {
      tick,
      loop: 0,
      weather: { cloud: 0.2, rain: 0, wet: 0, sun: 0.8, wind: 0.1, direction: 90 },
      agents: [
        { id: "mara", place, mode: "At place" },
        { id: "kit", place: "w-1", mode: "At place" },
      ],
    },
    events: [],
    messages: [],
    actResults: [],
    done: false,
    warnings: [],
  });

  // Path 1: start at 07:00, then seek forward to 18:30 (minute 1110).
  recordLiveFrame(makeReply(0, 420, "h-1"), society, input);
  recordLiveFrame(makeReply(690, 1110, "w-1", true), society, input);
  const forwardPov = getAgentPov(society, mara).needs;
  const forwardSummary = getSocietyEconomySummary(society);

  // Path 2: jump ahead to 23:00 (minute 1380), then seek backward to 18:30 (minute 1110).
  recordLiveFrame(makeReply(960, 1380, "h-1", true), society, input);
  recordLiveFrame(makeReply(690, 1110, "w-1", true), society, input);
  const backwardPov = getAgentPov(society, mara).needs;
  const backwardSummary = getSocietyEconomySummary(society);

  // Path 3: reset completely and seek directly to 18:30.
  resetAgentPov();
  recordLiveFrame(makeReply(690, 1110, "w-1", true), society, input);
  const directPov = getAgentPov(society, mara).needs;
  const directSummary = getSocietyEconomySummary(society);

  assert.deepEqual(forwardPov, backwardPov);
  assert.deepEqual(forwardPov, directPov);
  assert.deepEqual(forwardSummary, backwardSummary);
  assert.deepEqual(forwardSummary, directSummary);
});

test("place classification uses Society metadata and routine-places stripping with zero English regexes", () => {
  const ziggurat = { ...teamFields("ziggurat-1", "Ziggurat 1"), groupType: "Organization", buildingUse: "cafe" };
  const decoyCafe = { ...teamFields("corner-cafe", "Corner Cafe"), groupType: "Organization", mapSymbol: "office", buildingUse: "office" };
  const obsidian = { ...teamFields("obsidian-spire", "Obsidian Spire"), groupType: "Household", mapSymbol: "house" };
  const society: Society = {
    id: "meta-city",
    name: "Meta City",
    description: "",
    teams: [ziggurat, decoyCafe, obsidian],
    people: [makePerson("a1", "Ada", ["obsidian-spire", "corner-cafe"])],
    relations: [],
  };

  // "Ziggurat 1" has no English food words, yet buildingUse: "cafe" satisfies hunger & social!
  const zigClass = classifyPlace(society, "ziggurat-1");
  assert.equal(zigClass.isFood, true);
  assert.equal(zigClass.isCafe, true);
  assert.equal(zigClass.isSocialVenue, true);
  assert.equal(zigClass.isHome, false);

  const atOffice = computeBodyNeeds(baseInput({ society, bodyId: "a1", minute: 740, placeId: "corner-cafe" }));
  const atZiggurat = computeBodyNeeds(baseInput({ society, bodyId: "a1", minute: 740, placeId: "ziggurat-1" }));
  assert.ok(atZiggurat.hunger < atOffice.hunger, "buildingUse: cafe satisfies hunger regardless of name");
  assert.ok(atZiggurat.social > atOffice.social, "buildingUse: cafe boosts social regardless of name");

  // "Corner Cafe" has buildingUse: "office", so English name must NOT trick it into being food/cafe!
  const decoyClass = classifyPlace(society, "corner-cafe");
  assert.equal(decoyClass.isWork, true);
  assert.equal(decoyClass.isFood, false);
  assert.equal(decoyClass.isCafe, false);

  // shared_room_ and /common wrappers resolve to the underlying Household metadata.
  const sharedRoom = classifyPlace(society, "shared_room_obsidian-spire");
  assert.equal(sharedRoom.resolvedId, "obsidian-spire");
  assert.equal(sharedRoom.isHome, true);
  assert.equal(sharedRoom.isCommonArea, true);
  assert.equal(sharedRoom.isSocialVenue, true);

  const commonAnchor = classifyPlace(society, "obsidian-spire/common");
  assert.equal(commonAnchor.resolvedId, "obsidian-spire");
  assert.equal(commonAnchor.isHome, true);
  assert.equal(commonAnchor.isCommonArea, true);
});

test("body-id keying collapses nested Mind archetypes onto one shared body and omits budget", () => {
  resetAgentPov();
  const mindRoot = { ...teamFields("luna-mind", "Luna"), groupType: "Mind", sceneRenderer: "mind", leadId: "luna-persona" };
  const shadowTeam = { ...teamFields("luna-shadow", "Shadow", "luna-mind") };
  const animaTeam = { ...teamFields("luna-anima", "Anima", "luna-mind") };
  const personaTeam = { ...teamFields("luna-persona", "Persona", "luna-mind") };
  const shadow = makePerson("luna-shadow-agent", "Shadow", ["luna-shadow"]);
  const anima = makePerson("luna-anima-agent", "Anima", ["luna-anima"]);
  const persona = makePerson("luna-representative", "Luna", ["luna-persona"]);
  const mindSociety: Society = {
    id: "luna-realm",
    name: "Luna",
    description: "Jungian mind",
    sceneRenderer: "mind",
    teams: [mindRoot, shadowTeam, animaTeam, personaTeam],
    people: [shadow, anima, persona],
    relations: [],
  };

  assert.equal(bodyIdFor(mindSociety, shadow), "luna-mind");
  assert.equal(bodyIdFor(mindSociety, anima), "luna-mind");
  assert.equal(bodyIdFor(mindSociety, persona), "luna-mind");
  assert.equal(hasMonetaryBudget(mindSociety), false);
  assert.deepEqual(declaredNeeds(mindSociety), ["energy", "hunger", "social", "mood"]);

  const allVitals = getAllAgentVitals(mindSociety);
  assert.equal(allVitals.size, 1);
  assert.deepEqual(allVitals.get("luna-mind")?.personIds, ["luna-shadow-agent", "luna-anima-agent", "luna-representative"]);
  assert.equal(allVitals.get("luna-mind")?.needs.budget, undefined);

  const shadowPov = getAgentPov(mindSociety, shadow);
  const personaPov = getAgentPov(mindSociety, persona);
  assert.deepEqual(shadowPov.needs, personaPov.needs);

  const summary = getSocietyEconomySummary(mindSociety);
  assert.equal(summary.bodyCount, 1);
  assert.equal(summary.monetary, false);
  assert.equal(summary.totalCredits, undefined);

  const evalNonMonetary = evaluateAgentUtility(shadowPov.needs, {
    minute: 750, exposedToRain: false, rain: 0, waitingTransit: false, nearbyCount: 0, goal: "Reflect",
  });
  assert.equal(evalNonMonetary.candidates.some((c) => c.id === "earn_credits"), false);
});

test("rain exposure drops mood and Utility AI prioritizes shelter, hunger, rest, social and goal", () => {
  const dry = computeBodyNeeds(baseInput({ bodyId: "walker-1", minute: 560, inTransit: true, mode: "Walk" }));
  const rainy = computeBodyNeeds(baseInput({
    bodyId: "walker-1",
    minute: 560,
    weather: { weather_rain: 0.75, weather_sun: 0.1, temperature: 11 },
    inTransit: true,
    mode: "Walk",
  }));
  assert.ok(rainy.mood < dry.mood - 10);

  const shelter = evaluateAgentUtility(rainy, {
    minute: 560, exposedToRain: true, rain: 0.75, waitingTransit: false, nearbyCount: 0, goal: "File edition",
  });
  assert.equal(shelter.top.id, "seek_shelter");

  const hungry = evaluateAgentUtility({ energy: 70, hunger: 86, social: 65, mood: 60, budget: 42 }, {
    minute: 750, exposedToRain: false, rain: 0, waitingTransit: false, nearbyCount: 0, goal: "Edit copy",
  });
  assert.equal(hungry.top.id, "eat_meal");
  assert.match(hungry.top.desire, /lunch.*42 cr/i);

  const tired = evaluateAgentUtility({ energy: 18, hunger: 30, social: 65, mood: 55, budget: 40 }, {
    minute: 1020, exposedToRain: false, rain: 0, waitingTransit: false, nearbyCount: 0, goal: "Edit copy",
  });
  assert.equal(tired.top.id, "rest_home");

  const lonely = evaluateAgentUtility({ energy: 75, hunger: 25, social: 14, mood: 58, budget: 40 }, {
    minute: 660, exposedToRain: false, rain: 0, waitingTransit: false, nearbyCount: 0, goal: "Edit copy",
  });
  assert.equal(lonely.top.id, "socialize");

  const steady = evaluateAgentUtility({ energy: 82, hunger: 20, social: 74, mood: 80, budget: 55 }, {
    minute: 600, exposedToRain: false, rain: 0, waitingTransit: false, nearbyCount: 1, goal: "File the front page",
  });
  assert.equal(steady.top.id, "pursue_goal");
  assert.equal(steady.top.desire, "File the front page");
});

test("getSocietyEconomySummary aggregates circulating credits, avg mood and avg energy across bodies", () => {
  const work = { ...teamFields("desk", "Copy desk"), groupType: "Organization", mapSymbol: "office", buildingUse: "press" };
  const a = makePerson("mara", "Pica-4", ["desk"]);
  const b = makePerson("kit", "Spool-8", ["desk"]);
  const society: Society = { id: "press-shift", name: "Press shift", description: "", teams: [work], people: [a, b], relations: [] };

  const all = getAllAgentVitals(society, {
    tick: 12,
    localMinute: 660,
    agents: [
      { id: "mara", place: "desk", mode: "At place" },
      { id: "kit", place: "desk", mode: "At place" },
    ],
  });
  const summary = getSocietyEconomySummary(society, {
    tick: 12,
    localMinute: 660,
    agents: [
      { id: "mara", place: "desk", mode: "At place" },
      { id: "kit", place: "desk", mode: "At place" },
    ],
  });

  const maraNeeds = all.get("mara")!.needs;
  const kitNeeds = all.get("kit")!.needs;
  assert.equal(summary.bodyCount, 2);
  assert.equal(summary.monetary, true);
  assert.equal(summary.totalCredits, Math.round(((maraNeeds.budget ?? 0) + (kitNeeds.budget ?? 0)) * 10) / 10);
  assert.equal(summary.averageMood, Math.round(((maraNeeds.mood + kitNeeds.mood) / 2) * 10) / 10);
  assert.equal(summary.averageEnergy, Math.round(((maraNeeds.energy + kitNeeds.energy) / 2) * 10) / 10);
});

test("explicit affordances: [] infer nothing: no home, food, cafe, social or work, and vitals as at no place", () => {
  const society: Society = {
    id: "s", name: "S", description: "", people: [], relations: [], projectType: "society",
    teams: [
      { ...teamFields("bare-home", "Bare home"), groupType: "Household", mapSymbol: "house", affordances: [] },
      { ...teamFields("bare-cafe", "Bare cafe"), groupType: "Organization", buildingUse: "cafe", affordances: [] },
      { ...teamFields("school", "School"), groupType: "Organization", mapSymbol: "school", affordances: [] },
    ],
    outdoorPlaces: [{ id: "bare-park", kind: "park", name: "Bare park", district: "s", affordances: [] }],
    districts: [{ id: "old-town" }],
    places: [{ id: "bare-market", districtId: "old-town", kind: "market", use: "market", affordances: [] }],
  };
  const nowhere = computeBodyNeeds(baseInput({ society, placeId: "missing", nearbyCount: 0 }));
  for (const placeId of ["bare-home", "bare-cafe", "school", "bare-park", "bare-market", "bare-home/common", "shared_room_bare-home"]) {
    const place = classifyPlace(society, placeId);
    assert.deepEqual(place.needs, [], placeId);
    assert.deepEqual([place.isHome, place.isFood, place.isCafe, place.isShop, place.isCare, place.isSocialVenue, place.isWork],
      [false, false, false, false, false, false, false], placeId);
    const needs = computeBodyNeeds(baseInput({ society, placeId }));
    assert.deepEqual([needs.energy, needs.hunger, needs.social, needs.mood], [nowhere.energy, nowhere.hunger, nowhere.social, nowhere.mood], placeId);
  }
  const defaults = classifyPlace({ ...society, teams: society.teams.map((team) => ({ ...team, affordances: undefined })) }, "bare-home");
  assert.equal(defaults.isHome, true, "without explicit affordances the household serves home");
});

test("transit fares are not live purchases, pupils do not earn, and arriving at work adds no synthetic bonus", () => {
  const home = { ...teamFields("home-1", "Home"), groupType: "Household", mapSymbol: "house" };
  const office = { ...teamFields("work-1", "Office"), groupType: "Organization", mapSymbol: "office", buildingUse: "office" };
  const school = { ...teamFields("school-1", "School"), groupType: "Organization", mapSymbol: "school" };
  const adult: Person = { ...makePerson("adult-1", "Ada", ["home-1", "work-1"]), householdRole: "adult" };
  const pupil: Person = { ...makePerson("pupil-1", "Bram", ["home-1", "school-1"]), role: "Pupil", householdRole: "child" };
  const society: Society = { id: "money-city", name: "Money City", description: "", teams: [home, office, school], people: [adult, pupil], relations: [] };

  const onBus = computeBodyNeeds(baseInput({ society, bodyId: "adult-1", minute: 500, inTransit: true, mode: "Bus", placeId: "home-1" }));
  const walking = computeBodyNeeds(baseInput({ society, bodyId: "adult-1", minute: 500, inTransit: true, mode: "Walk", placeId: "home-1" }));
  assert.equal(onBus.spentToday, walking.spentToday, "riding paid transit must not add synthetic liveSpend");

  const arriving = getAllAgentVitals(society, {
    tick: 20, localMinute: 560,
    agents: [
      { id: "adult-1", place: "work-1", mode: "At place" },
      { id: "pupil-1", place: "school-1", mode: "At place" },
    ],
  });
  const commuting = getAllAgentVitals(society, {
    tick: 19, localMinute: 560,
    agents: [
      { id: "adult-1", from: "home-1", to: "work-1", progress: 0.5, mode: "Walk" },
      { id: "pupil-1", from: "home-1", to: "school-1", progress: 0.5, mode: "Bus" },
    ],
  });
  assert.equal(arriving.get("pupil-1")?.needs.earnedToday, 0, "pupils never earn credits at school");
  assert.equal(
    arriving.get("adult-1")?.needs.earnedToday,
    commuting.get("adult-1")?.needs.earnedToday,
    "arriving at a workplace must not add a synthetic +4 earning bump",
  );
});

test("night sleep home energy bonus stops once an agent wakes before 07:00", () => {
  const home = { ...teamFields("home-1", "Home"), groupType: "Household", mapSymbol: "house" };
  const society: Society = {
    id: "wake-city", name: "Wake City", description: "",
    teams: [home], people: [makePerson("sleeper", "Sleeper", ["home-1"])], relations: [],
  };

  // At 05:30 (minute 330, asleep at home): receives full +14 sleep bonus over an unclassed place.
  const asleepHome = computeBodyNeeds(baseInput({ society, bodyId: "sleeper", minute: 330, placeId: "home-1" }));
  const asleepAway = computeBodyNeeds(baseInput({ society, bodyId: "sleeper", minute: 330, placeId: "missing" }));
  assert.ok(asleepHome.energy - asleepAway.energy >= 13.5, `expected +14 sleep bonus at 05:30, got ${asleepHome.energy - asleepAway.energy}`);

  // At 06:55 (minute 415, past the 06:30..06:53 wake window, still < 420): receives only awake +7 home bonus.
  const awakeHome = computeBodyNeeds(baseInput({ society, bodyId: "sleeper", minute: 415, placeId: "home-1" }));
  const awakeAway = computeBodyNeeds(baseInput({ society, bodyId: "sleeper", minute: 415, placeId: "missing" }));
  assert.ok(awakeHome.energy - awakeAway.energy <= 7.1, `expected awake +7 bonus at 06:55, got ${awakeHome.energy - awakeAway.energy}`);
});

// Unit tests for turning project routine data and session records into Day and Month calendar views.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person, Society } from "@noopolis/model";
import { berlinSociety } from "../../simulation/cities/index.ts";
import { buildRoutineCalendar } from "./routine-calendar.ts";
import { getRoutineSessionSnapshot, recordRoutineFrame, resetRoutineSession } from "./routine-session.ts";
import type { RoutineSessionSnapshot } from "./routine-calendar-types.ts";

function makeSociety(overrides: Partial<Society> = {}): Society {
  return {
    id: "test-city",
    name: "Test City",
    description: "Test society",
    teams: [
      { id: "district-1", name: "Center", parentId: null, color: "blue", description: "", mode: "peer", dynamics: "", groupType: "Circle" },
      { id: "home-a", name: "Oak House", parentId: "district-1", color: "gold", description: "", mode: "peer", dynamics: "", groupType: "Household" },
      { id: "office-a", name: "Central Station", parentId: "district-1", color: "coral", description: "", mode: "peer", dynamics: "", groupType: "Organization", buildingUse: "depot" },
      { id: "cafe-a", name: "Corner Cafe", parentId: "district-1", color: "green", description: "", mode: "peer", dynamics: "", groupType: "Organization", buildingUse: "cafe" },
      { id: "church-a", name: "Old Church", parentId: "district-1", color: "blue", description: "", mode: "peer", dynamics: "", groupType: "Organization", buildingUse: "temple" },
    ],
    outdoorPlaces: [{ id: "park-a", name: "River Park", kind: "park", district: "district-1" }],
    people: [],
    relations: [],
    ...overrides,
  };
}

function makePerson(overrides: Partial<Person> = {}): Person {
  return {
    id: "ada",
    name: "Ada Example",
    role: "Dispatcher",
    story: "",
    goal: "Keep trains running on schedule.",
    instructions: "",
    teamIds: ["home-a", "office-a"],
    tools: [],
    ...overrides,
  };
}

test("weekday vs weekend: Kemal Yilmaz in Berlin gets a full weekday timeline and weekend days off", () => {
  const berlin = berlinSociety();
  const kemal = berlin.people.find((p) => p.id === "kemal-yilmaz");
  assert.ok(kemal, "Kemal Yilmaz exists in Berlin");

  const session: RoutineSessionSnapshot = {
    projectId: berlin.id,
    live: true,
    tick: 120,
    startMinute: 315,
    minutesPerTick: 1,
    currentMinute: 390, // 06:30
    currentDayIndex: 0, // Monday 2026-06-01
    agent: { id: kemal.id, place: "hauptbahnhof" },
    events: [{ tick: 55, dayIndex: 0, minute: 370, kind: "presence.arrived", actor: kemal.id, target: "hauptbahnhof", payload: { place: "hauptbahnhof" } }],
    laws: [],
    placeLabels: {},
  };

  const cal = buildRoutineCalendar(berlin, kemal, session);
  assert.equal(cal.mode, "calendar");
  assert.equal(cal.today.weekday, "mon");
  assert.equal(cal.today.pattern, "weekday");
  assert.equal(cal.today.workWindow, "06:10-14:30");

  const kinds = cal.today.blocks.map((b) => b.kind);
  assert.ok(kinds.includes("sleep"), "includes sleep");
  assert.ok(kinds.includes("commute"), "includes commute");
  assert.ok(kinds.includes("work"), "includes work");
  assert.ok(kinds.includes("meal"), "includes lunch meal");
  assert.ok(kinds.includes("home"), "includes evening home block");

  const workBlock = cal.today.blocks.find((b) => b.kind === "work");
  assert.equal(workBlock?.placeId, "hauptbahnhof");
  assert.equal(workBlock?.placeTargetId, "hauptbahnhof");

  // At 06:30 Kemal is at Berlin Hauptbahnhof matching his Work block.
  assert.equal(cal.comparison.status, "on-plan");
  assert.equal(cal.comparison.plannedBlock?.kind, "work");
  assert.equal(cal.comparison.actualPlaceId, "hauptbahnhof");

  // Saturday (dayIndex 5) is weekend off with no work blocks.
  const saturday = cal.dayFor(5);
  assert.equal(saturday.weekday, "sat");
  assert.equal(saturday.pattern, "weekend");
  assert.equal(saturday.blocks.some((b) => b.kind === "work"), false);

  // Month view reflects weekday vs weekend patterns across June 2026.
  const june = cal.monthFor(2026, 6);
  const mon1 = june.days.find((d) => d.dateIso === "2026-06-01");
  const sat6 = june.days.find((d) => d.dateIso === "2026-06-06");
  assert.equal(mon1?.pattern, "weekday");
  assert.equal(mon1?.isToday, true);
  assert.equal(sat6?.pattern, "weekend");
});

test("someone in a team inside their workplace is on plan there", () => {
  const society = makeSociety();
  society.teams.push({ id: "desk-a", name: "Dispatch desk", parentId: "office-a", color: "coral", description: "", mode: "peer", dynamics: "", groupType: "Team" });
  const ada = makePerson({ teamIds: ["home-a", "desk-a"], work: "office-a" });
  society.people.push(ada);
  const session: RoutineSessionSnapshot = {
    projectId: society.id, live: true, tick: 300, startMinute: 420, minutesPerTick: 1, currentMinute: 660, currentDayIndex: 0,
    agent: { id: ada.id, place: "desk-a" }, events: [], laws: [], placeLabels: {},
  };
  const cal = buildRoutineCalendar(society, ada, session);
  assert.equal(cal.comparison.plannedBlock?.placeId, "office-a");
  assert.equal(cal.comparison.status, "on-plan");
});

test("a group's weekly meeting shows on its day: a resident with no job goes to the Saturday club", () => {
  const lea = makePerson({ id: "lea", name: "Lea Schneider", teamIds: ["home-a", "circle"] });
  const society = makeSociety({ people: [lea] });
  society.teams.push({ id: "circle", name: "Neighbours' Circle", parentId: null, color: "teal", description: "", mode: "peer", dynamics: "", groupType: "Circle",
    meets: { place: "cafe-a", days: ["sat"], time: "10:00", minutes: 90 } });
  const cal = buildRoutineCalendar(society, lea, null, { baseDateIso: "2026-06-01" });
  const saturday = cal.dayFor(5), friday = cal.dayFor(4);
  assert.equal(saturday.weekday, "sat");
  assert.equal(saturday.blocks.some((b) => b.title === "Meeting" && b.placeId === "cafe-a" && b.startMinute === 600), true);
  assert.equal(friday.blocks.some((b) => b.placeId === "cafe-a"), false);
});

test("a goal with days appears only on its matching weekdays in both day and month views", () => {
  const person = makePerson({
    id: "promoted-bartender",
    promotedFrom: "hospitality:4",
    trips: [],
  });
  const society = makeSociety({
    people: [person],
    populationSettings: {
      groups: [
        {
          id: "hospitality",
          label: "Hospitality",
          size: { count: 20 },
          home: { affordance: "home" },
          work: { affordance: "work" },
          routine: {
            activities: [
              { id: "work", need: "work", at: "work", start: "14:00", stay: 360, days: ["tue", "wed", "thu", "fri", "sat"] },
              { id: "mass", need: "worship", at: { affordance: ["worship"] }, start: "10:00", stay: 60, days: ["sun"] },
            ],
          },
        },
      ],
    },
  });

  const cal = buildRoutineCalendar(society, person, null, { baseDateIso: "2026-06-01" });
  assert.equal(cal.mode, "calendar");
  assert.equal(cal.personKind, "promoted");

  // Monday (day 0): day off (work is Tue-Sat, mass is Sun).
  const mon = cal.dayFor(0);
  assert.equal(mon.pattern, "day-off");
  assert.equal(mon.blocks.some((b) => b.title === "Work"), false);
  assert.equal(mon.blocks.some((b) => b.title === "Mass"), false);

  // Tuesday (day 1): has Work.
  const tue = cal.dayFor(1);
  assert.equal(tue.pattern, "weekday");
  assert.equal(tue.blocks.some((b) => b.title === "Work" && b.startMinute === 840), true);

  // Sunday (day 6): has Mass at Old Church and no Work.
  const sun = cal.dayFor(6);
  assert.equal(sun.weekday, "sun");
  assert.equal(sun.blocks.some((b) => b.title === "Mass" && b.placeId === "church-a"), true);
  assert.equal(sun.blocks.some((b) => b.title === "Work"), false);

  const june = cal.monthFor(2026, 6);
  assert.equal(june.days.find((d) => d.dateIso === "2026-06-01")?.pattern, "day-off");
  assert.equal(june.days.find((d) => d.dateIso === "2026-06-02")?.pattern, "weekday");
  assert.equal(june.days.find((d) => d.dateIso === "2026-06-06")?.pattern, "custom");
});

test("an event on one date appears only on that date alongside meetings, laws and world events", () => {
  const person = makePerson({
    civicRole: "civilian",
    trips: [
      { id: "out", from: "home-a", to: "office-a", departure: "08:00", minutes: 15, mode: "Walk", channels: [] },
      { id: "org-meeting", from: "office-a", to: "cafe-a", departure: "10:30", minutes: 10, mode: "Walk", channels: ["Cross-org meeting"] },
      { id: "return-to-org", from: "cafe-a", to: "office-a", departure: "11:30", minutes: 10, mode: "Walk", channels: ["Cross-org meeting"] },
      { id: "back", from: "office-a", to: "home-a", departure: "17:00", minutes: 15, mode: "Walk", channels: [] },
    ],
    schedule: [
      { title: "Dental appointment", kind: "appointment", date: "2026-06-10", start: "15:00", duration: 45, place: "cafe-a" },
    ],
  });
  const society = makeSociety({
    people: [person],
    liveSession: { startMinute: 480, roadChanges: [{ tick: 30, section: "main-st", closed: true }] },
    civics: {
      roles: [{ id: "civilian", name: "Civilian", rank: 9, reportsTo: null, dress: "civilian", permissions: ["read"] }],
      rulebook: { name: "City Code", rules: [] },
      agenda: [
        {
          kind: "enact", id: "curfew-1", day: 0, time: "08:30", by: "ada",
          rule: { id: "curfew", title: "Evening curfew", attributes: ["civilian"], deontic: "must", aim: "stay indoors after 22:00", conditions: "", orElse: "" },
        },
      ],
    },
  });

  const cal = buildRoutineCalendar(society, person, null, { baseDateIso: "2026-06-01" });
  const june = cal.monthFor(2026, 6);
  const jun9 = june.days.find((d) => d.dateIso === "2026-06-09");
  const jun10 = june.days.find((d) => d.dateIso === "2026-06-10");
  const jun11 = june.days.find((d) => d.dateIso === "2026-06-11");

  assert.equal(jun9?.events.some((e) => e.title === "Dental appointment"), false);
  assert.equal(jun10?.events.some((e) => e.title === "Dental appointment" && e.kind === "appointment"), true);
  assert.equal(jun11?.events.some((e) => e.title === "Dental appointment"), false);

  // Day 0 carries the enacted law, the road closure world event, and the recurring cross-org meeting.
  const day0 = cal.dayFor(0);
  assert.equal(day0.events.some((e) => e.kind === "law" && e.title.includes("Evening curfew")), true);
  assert.equal(day0.events.some((e) => e.kind === "world" && e.title.includes("main-st closed")), true);
  assert.equal(day0.events.some((e) => e.kind === "meeting"), true);
});

test("late arrival and gave-up incidents appear in live comparison, day view and month history", () => {
  const person = makePerson({
    trips: [
      { id: "out", from: "home-a", to: "office-a", departure: "08:00", minutes: 15, mode: "Walk", channels: [] },
      { id: "back", from: "office-a", to: "home-a", departure: "17:00", minutes: 15, mode: "Walk", channels: [] },
    ],
  });
  const society = makeSociety({ people: [person] });

  // Day 0 had a 15m late arrival at Central Station (planned 08:15, arrived 08:30); Day 1 had a gave-up goal.
  const session: RoutineSessionSnapshot = {
    projectId: society.id,
    live: true,
    tick: 1500,
    startMinute: 480,
    minutesPerTick: 1,
    currentMinute: 540, // 09:00 on Day 1
    currentDayIndex: 1,
    agent: { id: person.id, place: "home-a" },
    events: [
      { tick: 30, dayIndex: 0, minute: 510, kind: "presence.arrived", actor: person.id, target: "office-a", payload: { place: "office-a" } },
      { tick: 1495, dayIndex: 1, minute: 535, kind: "goal.missed", actor: person.id, target: "office-a", payload: { place: "office-a", day: 1 } },
    ],
    laws: [],
    placeLabels: {},
  };

  const cal = buildRoutineCalendar(society, person, session, { baseDateIso: "2026-06-01" });
  const day0 = cal.dayFor(0);
  assert.equal(day0.simulated, true);
  assert.equal(day0.incidents.some((i) => i.incident === "late" && i.minutesLate === 15), true);
  assert.ok(day0.historySummary?.includes("Late arrival"));

  // On Day 1 at 09:00, agent gave up and is still at home.
  assert.equal(cal.comparison.status, "gave-up");
  assert.equal(cal.today.incidents.some((i) => i.incident === "gave-up"), true);

  // Month view exposes both simulated history days.
  const june = cal.monthFor(2026, 6);
  const mon1 = june.days.find((d) => d.dateIso === "2026-06-01");
  const tue2 = june.days.find((d) => d.dateIso === "2026-06-02");
  assert.equal(mon1?.simulated, true);
  assert.equal(mon1?.incidents.length, 1);
  assert.equal(tue2?.isToday, true);
  assert.equal(tue2?.incidents.some((i) => i.incident === "gave-up"), true);
});

test("crowd member without a routine shows its goals while workHours tuple builds a routine", () => {
  const crowdMember = makePerson({
    id: "residents:42",
    name: "Resident 42",
    goal: "Visit the riverfront market before dusk.",
    trips: [],
  });
  const shiftPerson = makePerson({
    id: "shift-worker",
    name: "Shift Worker",
    trips: [],
    workHours: ["06:00", "14:30"],
  });
  const society = makeSociety({ people: [crowdMember, shiftPerson] });

  const crowdCal = buildRoutineCalendar(society, crowdMember, null);
  assert.equal(crowdCal.mode, "goals-only");
  assert.equal(crowdCal.personKind, "crowd");
  assert.equal(crowdCal.goals.some((g) => g.title.includes("riverfront market")), true);

  const shiftCal = buildRoutineCalendar(society, shiftPerson, null);
  assert.equal(shiftCal.mode, "calendar");
  assert.equal(shiftCal.today.workWindow, "06:00-14:30");
});

test("recordRoutineFrame captures goal.late events for getRoutineSessionSnapshot", () => {
  resetRoutineSession();
  const person = makePerson();
  const society = makeSociety({ people: [person] });
  recordRoutineFrame(
    {
      frame: { tick: 10, loop: 0, agents: [{ id: person.id, place: "office-a" }], daylight: { minute: 525, light: 1, phase: "day" } },
      simTime: 600,
      localMinute: 525,
      events: [{ kind: "goal.late", actor: person.id, target: "office-a", payload: { place: "office-a", minutesLate: 12 } as Record<string, unknown> }],
    },
    society,
    { places: { "office-a": { label: "Central Station" } }, minutesPerTick: 1, settings: { startMinute: 515 } },
  );
  const snap = getRoutineSessionSnapshot(society, person);
  assert.ok(snap);
  assert.equal(snap.currentMinute, 525);
  assert.equal(snap.events.some((e) => e.kind === "goal.late"), true);
  resetRoutineSession();
});

test("Simfile actor goals with days and world generators feed day, month and special events", () => {
  const person = makePerson({ id: "ada", trips: [] });
  const simfile = [
    'simfile_version: "0.2"',
    'clock: { tick: "1m" }',
    "actors:",
    "  ada:",
    "    goals:",
    '      - { at: "office-a", by: "09:00", stay: "6h", days: { every: 7, on: [0, 1, 2, 3, 4] }, label: "Weekday shift" }',
    '      - { at: "park-a", by: "11:00", stay: "90m", days: { every: 7, on: [6] }, label: "Sunday walk" }',
    "generators:",
    "  festival_bell:",
    '    kind: "deterministic"',
    '    variable: "festival_active"',
    '    set_eq: "1"',
  ].join("\n");
  const society = makeSociety({ people: [person], worldFiles: { Simfile: simfile } });

  const cal = buildRoutineCalendar(society, person, null, { baseDateIso: "2026-06-01" });
  assert.equal(cal.mode, "calendar");
  assert.equal(cal.dayFor(0).blocks.some((b) => b.title === "Weekday shift" && b.startMinute === 540), true);
  assert.equal(cal.dayFor(0).blocks.some((b) => b.title === "Sunday walk"), false);
  assert.equal(cal.dayFor(6).blocks.some((b) => b.title === "Sunday walk" && b.placeId === "park-a"), true);
  assert.equal(cal.dayFor(6).blocks.some((b) => b.title === "Weekday shift"), false);
  assert.equal(cal.specialEvents.some((e) => e.kind === "world" && e.title.includes("festival bell")), true);
});

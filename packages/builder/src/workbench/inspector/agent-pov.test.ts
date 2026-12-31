import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person, Society } from "@noopolis/model";
import { getAgentPov, recordLiveFrame, resetAgentPov, showProfileReplay } from "./agent-pov.ts";
import { describeActivity, serviceWords, type PovInput } from "./agent-pov-activity.ts";

const kit: Person = {
  id: "kit",
  name: "Kit",
  role: "Reporter",
  story: "",
  goal: "File the morning edition before noon.",
  instructions: "Check two sources before publishing.",
  teamIds: [],
  tools: [],
};

const society: Society = {
  id: "press-shift",
  name: "Press shift",
  description: "Newsroom",
  teams: [],
  people: [kit],
  relations: [],
};

const input: PovInput = {
  places: { stop1: { label: "Harbor Stop" }, desk: { label: "Newsroom" } },
  settings: { roadLabels: {} },
};

test("recordLiveFrame captures bus wait frustration, rain perceptions, and speech", () => {
  resetAgentPov();
  for (let tick = 1; tick <= 3; tick++) {
    recordLiveFrame(
      {
        type: "frame",
        simTime: tick,
        localMinute: 510 + tick,
        frame: {
          tick,
          loop: 0,
          weather: { cloud: 0.8, rain: 0.4, wet: 0.5, sun: 0.2, wind: 0.3, direction: 0 },
          agents: [{ id: "kit", place: "stop1", to: "desk", mode: "Bus", stage: "waiting", service: "Line 4" }],
        },
        events: [],
        messages: tick === 3 ? [{ from: "kit", text: "Bus is late, calling the desk.", status: "delivered" }] : [],
        actResults: [],
        done: false,
        warnings: [],
      },
      society,
      input,
    );
  }
  const pov = getAgentPov(society, kit);
  assert.equal(pov.live, true);
  assert.equal(pov.mood, "Impatient");
  assert.match(pov.activity, /^Waiting for the Line 4 to Newsroom$/);
  assert.ok(pov.feed.some((e) => e.kind === "perception" && /behind schedule/i.test(e.text)));
  assert.ok(pov.feed.some((e) => e.kind === "thought" && /morning edition/i.test(e.text)));
  assert.ok(pov.feed.some((e) => e.kind === "speech" && /Bus is late/i.test(e.text)));
});

test("recordLiveFrame attaches structured agent and place mentions without matching names in spoken text", () => {
  const mara: Person = { ...kit, id: "mara", name: "Pica-4", role: "Editor" };
  const richSociety: Society = {
    ...society,
    teams: [
      { id: "desk", name: "Newsroom", groupType: "Organization", parentId: null, description: "", mode: "", dynamics: "", color: "blue" },
      { id: "press", name: "Print works", groupType: "Organization", parentId: null, description: "", mode: "", dynamics: "", color: "coral" },
    ],
    people: [kit, mara],
  };
  const richInput: PovInput = {
    places: { desk: { label: "Newsroom" }, press: { label: "Print works" } },
    settings: { roadLabels: {} },
  };
  resetAgentPov();
  recordLiveFrame(
    {
      type: "frame",
      simTime: 60,
      localMinute: 541,
      frame: {
        tick: 1,
        loop: 0,
        agents: [
          { id: "kit", place: "press" },
          { id: "mara", place: "press" },
        ],
      },
      events: [{ kind: "presence.arrived", actor: "kit", target: "press", payload: { place: "press" } }],
      messages: [{ from: "mara", text: "See you back at Newsroom.", status: "delivered" }],
      actResults: [],
      done: false,
      warnings: [],
    },
    richSociety,
    richInput,
  );
  const pov = getAgentPov(richSociety, kit);
  const arrived = pov.feed.find((e) => e.text === "Arrived at Print works.");
  assert.deepEqual(arrived?.parts, [
    "Arrived at ",
    { kind: "place", id: "press", label: "Print works", action: "visit-place" },
    ".",
  ]);
  const heard = pov.feed.find((e) => e.label === "Heard");
  assert.deepEqual(heard?.parts, [
    { kind: "agent", id: "mara", label: "Pica-4", action: "follow-agent" },
    ": “See you back at Newsroom.”",
  ]);
  assert.deepEqual(pov.nearbyParts, [
    { kind: "agent", id: "mara", label: "Pica-4", action: "follow-agent" },
  ]);
});

test("an earlier frame shows the original location, needs and thoughts, then returns to the live profile", () => {
  resetAgentPov();
  const frame = (tick: number, minute: number, place: string) => ({
    type: "frame" as const, simTime: tick * 60, localMinute: minute, frame: { tick, loop: 0, agents: [{ id: kit.id, place }] },
    events: [], messages: [{ from: kit.id, text: "At " + place, status: "delivered" }], actResults: [], done: false, warnings: [],
  });
  const first = frame(3, 543, "stop1"), second = frame(103, 643, "desk");
  recordLiveFrame(first, society, input);
  const atStop = getAgentPov(society, kit);
  recordLiveFrame(second, society, input);
  const atDesk = getAgentPov(society, kit);
  assert.notDeepEqual(atStop, atDesk);
  showProfileReplay(first);
  assert.deepEqual(getAgentPov(society, kit), atStop);
  showProfileReplay(null);
  assert.deepEqual(getAgentPov(society, kit), atDesk);
});

test("a waiting rider reads the service in words: the lift, a line by its mode and number, never its id", () => {
  const lines: PovInput = { ...input, settings: { transitLines: { "u2": { name: "U2 Pankow", ref: "U2", mode: "Subway" } } } };
  assert.deepEqual(serviceWords("lift/brewed-awakening/main-lift", lines), { label: "the lift", vehicle: "lift" });
  assert.deepEqual(serviceWords("service/123", lines), { label: "transit", vehicle: "ride" });
  assert.deepEqual(serviceWords("u2", lines), { label: "the subway U2", vehicle: "subway" });
  const waiting = describeActivity({ id: "lena", place: "stop1", to: "desk", stage: "waiting", service: "lift/brewed-awakening/main-lift" }, lines, null);
  assert.equal(waiting.activity, "Waiting for the lift to Newsroom");
  resetAgentPov();
  for (let tick = 1; tick <= 3; tick++) {
    recordLiveFrame({
      type: "frame", simTime: tick, localMinute: 490 + tick, events: [], messages: [], actResults: [], done: false, warnings: [],
      frame: { tick, loop: 0, agents: [{ id: "kit", place: "stop1", to: "desk", stage: "waiting", service: "lift/brewed-awakening/main-lift" }] },
    }, society, lines);
  }
  const thoughts = getAgentPov(society, kit).feed.filter((e) => e.kind === "thought").map((e) => e.text).join(" ");
  assert.match(thoughts, /If this lift doesn't show soon/);
  assert.doesNotMatch(thoughts, /bus/);
});

test("a resident sees an accident at its recorded time only within walking distance", () => {
  const away: Person = { ...kit, id: "away", name: "Distant resident" };
  const town = { ...society, people: [kit, away] };
  const content = "Traffic accident on River Street";
  resetAgentPov();
  recordLiveFrame({
    type: "frame", simTime: 450, localMinute: 632, done: false, warnings: [], messages: [], actResults: [],
    frame: { tick: 30, loop: 0, agents: [
      { id: kit.id, at: [645, .32, -200, 0] },
      { id: away.id, at: [660, .32, -200, 0] },
    ] },
    events: [{ kind: "road.accident", payload: { tick: 29, content, value: { at: [640, -200], minute: 630.5 } } }],
  }, town, input);
  const noted = (person: Person) => getAgentPov(town, person).feed.find(e => e.text === content);
  const entry = noted(kit);
  assert.equal(entry?.kind, "perception");
  assert.equal(entry?.tick, 29);
  assert.equal(entry?.time, "10:30");
  assert.equal(noted(away), undefined);
  resetAgentPov();
});

import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person, Society } from "@noopolis/model";
import { getAgentPov, recordLiveFrame, resetAgentPov, type PovInput } from "./agent-pov.ts";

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
  assert.match(pov.activity, /Waiting for transit/);
  assert.ok(pov.feed.some((e) => e.kind === "perception" && /behind schedule/i.test(e.text)));
  assert.ok(pov.feed.some((e) => e.kind === "thought" && /morning edition/i.test(e.text)));
  assert.ok(pov.feed.some((e) => e.kind === "speech" && /Bus is late/i.test(e.text)));
});

import assert from "node:assert/strict";
import { test } from "vitest";
import { interventionRows, roleSummaries, serviceRows, servicesDetail, type ServiceRow } from "./systems-model.ts";

const rows: ServiceRow[] = [
  { id: "simfile", name: "Simulation", active: true, detail: "", configurable: true },
  { id: "clock", name: "Clock speed", active: true, detail: "", configurable: false },
  { id: "weather", name: "Weather", active: true, detail: "", configurable: true },
  { id: "transit", name: "Public transport", active: false, detail: "", configurable: false },
];

test("services leave out the session engine and clock", () => {
  assert.deepEqual(serviceRows(rows).map((row) => row.id), ["weather", "transit"]);
});

test("the services summary counts what runs", () => {
  assert.equal(servicesDetail(serviceRows(rows)), "1 of 2 services running");
  assert.equal(servicesDetail([]), "None in this world");
});

test("Edit street is offered only where the world has a street", () => {
  assert.equal(interventionRows(true)[0]?.unavailable, undefined);
  assert.match(interventionRows(false)[0]?.unavailable ?? "", /no street/);
});

test("the three roles keep their audience", () => {
  const roles = roleSummaries(serviceRows(rows), interventionRows(false));
  assert.deepEqual(roles.map((r) => r.audience), ["Observer", "Residents", "Designer"]);
  assert.equal(roles[2]?.detail, "1 way to change the run");
});

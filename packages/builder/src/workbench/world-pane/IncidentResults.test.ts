import assert from "node:assert/strict";
import { test } from "vitest";
import { incidentMatches } from "./IncidentResults.tsx";
import { readingFrame } from "./use-instrument-readings.ts";

test("Find counts live street accidents by name or street until the road is clear", () => {
  const incident = { street: "River Street", time: "15:31", at: [6, 8] };
  const detail = { projectId: "town", tick: 30, agents: [], incidents: [incident, { ...incident, at: null }] };
  const frame = readingFrame(detail, "town");
  const search = { query: "  ACCIDENT ", peopleOnly: false, matches: 0 };
  assert.deepEqual(incidentMatches(frame, search), { hits: [incident], count: 1 });
  assert.equal(incidentMatches(frame, { ...search, query: "river", matches: 2 }).count, 3);
  assert.equal(incidentMatches(frame, { ...search, query: "main" }).count, 0);
  assert.equal(incidentMatches(frame, { ...search, peopleOnly: true }).count, 0);
  assert.equal(incidentMatches(readingFrame({ ...detail, incidents: [] }, "town"), search).count, 0);
  assert.equal(incidentMatches(readingFrame(detail, "another"), search).count, 0);
});

// Amsterdam Crowdmonitor hourly pedestrian counts. Weekday medians for 2 to 13 October 2023.
// https://api.data.amsterdam.nl/v1/crowdmonitor/passanten/?periode=uur&datumUur%5Bgte%5D=2023-10-02T00%3A00%3A00&datumUur%5Blt%5D=2023-10-14T00%3A00%3A00&sensor%5Bin%5D=GACM-04%2CCMSA-GAWW-21%2CGACM-01%2CGACM-03&_pageSize=1000&_sort=id
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityProjection, crowdMember, validateSociety, type PopulationDay } from "@noopolis/model";
import { amsterdamSociety } from "../cities/index.ts";
import { engineModule, prepareSession, type LiveSession, type SessionInput } from "../live/index.ts";

// Local street tangents follow the mapped footways. Cut a perpendicular screen line through
// each counter, long enough for both sidewalks but short of the next parallel street.
const project = cityProjection([52.3731, 4.8929]);
const counters = [
  ["GACM-04", 52.377014003, 4.898080934, 0.64, -0.77, 1424],
  ["CMSA-GAWW-21", 52.371930003, 4.895599934, 0.88, 0.47, 999],
  ["GACM-01", 52.370525003, 4.891661934, 0.28, -0.96, 270.5],
  ["GACM-03", 52.370566003, 4.892481934, 0.16, -0.99, 362.5],
] as const;

function screenLines() {
  return counters.map(([id, lat, lon, dx, dz, expected]) => {
    const [x, z] = project.project(lat, lon);
    return { id, expected, actual: 0, crosses(path: number[], i: number) {
      const u = path[i - 2]! - x, v = path[i - 1]! - z;
      const a = u * dx + v * dz, b = (path[i]! - x) * dx + (path[i + 1]! - z) * dz;
      if ((a >= 0) === (b >= 0)) return false;
      const t = a / (a - b);
      return Math.abs((u + t * (path[i]! - path[i - 2]!)) * dz - (v + t * (path[i + 1]! - path[i - 1]!)) * dx) <= 4;
    } };
  });
}

function auditIdentity(day: PopulationDay, input: SessionInput) {
  const ids = new Set<string>();
  for (const walk of day.walks) {
    assert.ok(input.places[walk.to], "unknown destination " + walk.to);
    for (const id of walk.members) {
      assert.ok(!ids.has(id), "two legs for " + id);
      ids.add(id);
      const person = crowdMember(day, id);
      assert.ok(person.home && input.places[person.home] && person.role, "missing home or role for " + id);
      assert.equal(person.at, undefined, "already inside " + id);
    }
  }
  return ids.size;
}

test("09:00 Amsterdam travellers have destinations and cross observed streets at weekday volumes", { timeout: 600_000 }, async () => {
  const { input, error } = prepareSession(validateSociety(amsterdamSociety()));
  assert.ok(input && input.minutesPerTick, error);
  const engine: { createSession(source: SessionInput): LiveSession } =
    await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const session = engine.createSession(input);
  const start = Math.round((540 - input.settings.startMinute) / input.minutesPerTick);
  const day = session.seekCoarse!(start).sample.crowd?.detail;
  assert.ok(day);
  for (const [role, place, expected] of [
    ["cashiers", "kalverstraat-market", 30], ["supermarket-staff", "kalverstraat-market", 50], ["bank-clerks", "herengracht-bank", 20],
  ] as const) {
    let staff = 0;
    for (const [group, row] of Object.entries(day.stays)) {
      if (crowdMember(day, group + ".0").role !== role) continue;
      for (let member = 0; member < row.length; member++) {
        assert.equal(crowdMember(day, group + "." + member).work, place);
        staff++;
      }
    }
    assert.equal(staff, expected, role);
  }
  const count = auditIdentity(day, input);
  assert.ok(count > 0);
  const lines = screenLines();
  for (let i = 0; i < Math.round(60 / input.minutesPerTick); i++) {
    const detail = session.step().sample.crowd?.detail;
    assert.ok(detail);
    auditIdentity(detail, input);
    for (const { path, members } of detail.walks) for (let j = 2; j < path.length; j += 2) {
      for (const line of lines) if (line.crosses(path, j)) line.actual += members.length;
    }
  }
  console.info("Amsterdam 09:00", count, "active walkers, hourly crossings", lines.map(line => [line.id, line.actual]));
  const missed = lines.filter(line => Math.abs(line.actual - line.expected) > line.expected * 0.15);
  assert.deepEqual(missed.map(({ id, actual, expected }) => [id, actual, expected]), [], "09:00 to 10:00 crossings");
});

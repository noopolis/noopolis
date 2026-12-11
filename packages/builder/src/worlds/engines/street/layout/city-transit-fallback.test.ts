import { expect, test, vi } from "vitest";
import { engineModule, sessionInput, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { cityMapFiles } from "#city-maps";
import * as transitData from "./city-transit-data.ts";
import { decodeCityTransit } from "./city-transit-format.ts";
import { installCityTransitLines } from "./city-transit-lower.ts";

test("a missing line, a broken track and duplicate stops leave the other service running", async () => {
  const project = berlinSociety();
  const raw = cityMapFiles("berlin")!.transit!;
  const u2 = raw.lines.find(line => line.id === "u2")!;
  const u5 = raw.lines.find(line => line.id === "u5")!;
  const u6 = raw.lines.find(line => line.id === "u6")!;
  const decoded = decodeCityTransit({ ...raw, lines: [
    u2, { ...u5, path: [100] }, { ...u6, stops: u6.stops.map(stop => ({ ...stop, id: "same" })) },
  ] });
  const reader = vi.spyOn(transitData, "cityTransit").mockReturnValue(decoded);
  try {
    const world: Parameters<typeof installCityTransitLines>[1] = {};
    const session: Parameters<typeof installCityTransitLines>[2] = { warnings: [] };
    expect(installCityTransitLines(project, world, session, 1, 1)).toBe(true);
    expect(Object.keys(world.services ?? {})).toEqual(["line-u2"]);
    expect(Object.keys(session.transitLines ?? {})).toEqual(["line-u2"]);
    expect(Object.keys(world.bodies ?? {})).toContain("line-u2/1");
    expect(Object.values(world.routes ?? {}).length).toBeGreaterThan(0);
    for (const route of Object.values(world.routes ?? {})) {
      expect(route).toMatchObject({ ride: { line: "line-u2" } });
    }
    const engine = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64")) as {
      createSession(input: SessionInput): LiveSession;
    };
    const input = sessionInput({
      Simfile: JSON.stringify({ ...world, simfile_version: "0.2", name: "test-transit", clock: { seed: "test", tick: "1m" } }),
      "live-session.json": JSON.stringify({ ...session, version: 1, world: "Simfile", worldOnly: true, ticks: 2, startMinute: 0 }),
    });
    const run = engine.createSession(input);
    run.step();
    expect(run.step().sample.bodies?.some(body => body.service === "line-u2")).toBe(true);
    expect(run.warnings).toEqual(session.warnings);
    expect(session.warnings).toEqual(["Some transit lines are unavailable for this run."]);
  } finally {
    reader.mockRestore();
  }
});

test("a missing Berlin transit map leaves the session without city lines", () => {
  const reader = vi.spyOn(transitData, "cityTransit").mockReturnValue(undefined);
  try {
    const world: Parameters<typeof installCityTransitLines>[1] = {};
    const session: Parameters<typeof installCityTransitLines>[2] = {};
    expect(installCityTransitLines(berlinSociety(), world, session, 1, 1)).toBe(false);
    expect(world.services).toBeUndefined();
    expect(session.warnings).toEqual(["Some transit lines are unavailable for this run."]);
  } finally {
    reader.mockRestore();
  }
});

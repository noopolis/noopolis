// Headless metrics for station boarding visibility and place arrival (baseline / regression).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { compileProject, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "./amsterdam-society.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../live/index.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

const START = 8 * 60;
const END = 9 * 60;
const stationStop = (id: string | undefined): boolean => !!id && /centraal|station/i.test(id);

test("Amsterdam morning rush keeps platform poses and place arrivals", { timeout: 120_000 }, () => {
  const society = structuredClone(amsterdamSociety());
  society.liveSession = { ...society.liveSession, startMinute: START - 15 };
  const input = sessionInput(compileProject(validateSociety(society), liveSessionFiles));
  const run = createSession(input);
  const perTick = input.minutesPerTick ?? 1;
  const toTick = Math.ceil((END - (START - 15)) / perTick);

  let platformAgentTicks = 0;
  let platformVisibleFrames = 0;
  let stationPlatformTicks = 0;
  let cohortArrivals = 0;
  let cohortArrivalsWithAt = 0;
  const boardedStation = new Set<string>();

  for (let tick = 0; tick <= toTick && !run.done; tick++) {
    const { sample, events, frame } = run.step();
    const minute = sample.variables.local_minute ?? 0;
    if (minute < START || minute >= END) continue;
    for (const event of events) {
      if (event.kind === "presence.arrived" && String(event.actor).includes(".")) {
        cohortArrivals++;
        if ((event.payload as { at?: unknown }).at) cohortArrivalsWithAt++;
      }
      if (event.kind === "service.boarded" && stationStop((event.payload as { stop?: string }).stop)) {
        boardedStation.add(String(event.actor));
      }
    }
    for (const agent of frame.agents) {
      if (!(agent.stage === "waiting" || agent.stage === "access" || agent.stage === "egress")) continue;
      platformAgentTicks++;
      if (agent.at && agent.at.length >= 3) platformVisibleFrames++;
      if (stationStop(agent.board) || stationStop(agent.alight)) {
        if (agent.at && agent.at.length >= 3) stationPlatformTicks++;
      }
    }
    for (const trip of sample.transit) {
      if (stationStop(trip.board) && trip.stage === "waiting" && trip.at) stationPlatformTicks++;
    }
  }

  const report = {
    boardedAtStations: boardedStation.size,
    cohortArrivals,
    cohortArrivalsWithAt,
    placeArrivalShare: cohortArrivals ? cohortArrivalsWithAt / cohortArrivals : 1,
    platformPoseShare: platformAgentTicks ? platformVisibleFrames / platformAgentTicks : 0,
    stationPlatformTicks,
  };
  writeFileSync("/tmp/station-doors-metrics.json", JSON.stringify(report, null, 2) + "\n");
  assert.ok(platformVisibleFrames > 40, "expected visible riders boarding and waiting on platforms");
  assert.ok(platformAgentTicks === 0 || platformVisibleFrames / platformAgentTicks > 0.35, "platform riders need visible poses");
  assert.ok(cohortArrivals === 0 || cohortArrivalsWithAt / cohortArrivals > 0.95, "walker trips should end at places with a pose");
});
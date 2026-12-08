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
const centraalStop = (id: string | undefined): boolean => id === "centraal-station";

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
  let boardedEvents = 0;
  let alightedEvents = 0;
  let centraalBoarded = 0;
  let centraalAlighted = 0;

  for (let tick = 0; tick <= toTick && !run.done; tick++) {
    const { sample, events, frame } = run.step();
    const minute = sample.variables.local_minute ?? 0;
    if (minute < START || minute >= END) continue;
    for (const event of events) {
      if (event.kind === "presence.arrived" && String(event.actor).includes(".")) {
        cohortArrivals++;
        if ((event.payload as { at?: unknown }).at) cohortArrivalsWithAt++;
      }
      const stop = (event.payload as { stop?: string }).stop;
      if (event.kind === "service.boarded" && stationStop(stop)) {
        boardedStation.add(String(event.actor));
        boardedEvents++;
      }
      if (event.kind === "service.alighted" && stationStop(stop)) alightedEvents++;
      if (event.kind === "service.boarded" && centraalStop(stop)) centraalBoarded++;
      if (event.kind === "service.alighted" && centraalStop(stop)) centraalAlighted++;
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
    boardedEvents,
    alightedEvents,
    centraalBoarded,
    centraalAlighted,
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
  assert.ok(centraalBoarded >= 200, "Centraal morning hour should show many boarding events in the recorded stream");
  assert.ok(centraalAlighted >= 50, "Centraal morning hour should show alighting events in the recorded stream");
});
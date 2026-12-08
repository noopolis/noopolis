// Headless metrics for station boarding visibility and place arrival (baseline / regression).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { compileProject, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "./amsterdam-society.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../live/index.ts";
import { cityMap } from "../../worlds/engines/street/layout/city-map-data.ts";
import { projectOnSegment } from "../../worlds/engines/street/layout/city-map-plane.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

const simStart = 7 * 60 + 45;
const morningStart = 8 * 60;
const morningEnd = 9 * 60;
const eveningStart = 17 * 60;
const eveningEnd = 18 * 60;
const stationStop = (id: string | undefined): boolean => !!id && /centraal|station/i.test(id);
const centraalStop = (id: string | undefined): boolean => id === "centraal-station";

/** Tram loop in front of Amsterdam Centraal (south of the concourse), not the NS platform shed. */
const centraalForecourt = { xmin: 196, xmax: 230, zmin: -252.5, zmax: -236 };
const onTramRail = (x: number, z: number, reach = 0.38): boolean => {
  const map = cityMap("amsterdam");
  for (const rail of map.rails) {
    if (rail.kind !== "tram") continue;
    const pts = rail.points;
    for (let i = 0; i + 1 < pts.length; i++) {
      const d = projectOnSegment([x, z], pts[i]!, pts[i + 1]!).distance;
      if (d < reach) return true;
    }
  }
  return false;
};
const inForecourt = (x: number, z: number): boolean =>
  x >= centraalForecourt.xmin && x <= centraalForecourt.xmax
  && z >= centraalForecourt.zmin && z <= centraalForecourt.zmax;

test("Amsterdam morning rush keeps platform poses and place arrivals", { timeout: 600_000 }, () => {
  const society = structuredClone(amsterdamSociety());
  society.liveSession = { ...society.liveSession, startMinute: simStart };
  const files = compileProject(validateSociety(society), liveSessionFiles);
  const sessionMeta = JSON.parse(String(files["live-session.json"])) as {
    transitLines?: Record<string, { mode: string; underground?: boolean }>;
  };
  const nsServices = new Set(
    Object.entries(sessionMeta.transitLines ?? {})
      .filter(([, meta]) => meta.mode === "train" && !meta.underground)
      .map(([id]) => id),
  );
  const input = sessionInput(files);
  const perTick = input.minutesPerTick ?? 1;
  input.settings.ticks = Math.ceil((eveningEnd + 45 - simStart) / perTick);
  const run = createSession(input);
  const toTick = input.settings.ticks;

  let platformAgentTicks = 0;
  let platformVisibleFrames = 0;
  let stationPlatformTicks = 0;
  let cohortArrivals = 0;
  let cohortArrivalsWithAt = 0;
  const boardedStation = new Set<string>();
  let nsCentraalBoardedMorning = 0;
  let nsCentraalAlightedMorning = 0;
  let nsCentraalBoardedEvening = 0;
  let nsCentraalAlightedEvening = 0;
  let forecourtTrackWalkerSamples = 0;
  const nsAtCentraal = (payload: { service?: string; stop?: string }): boolean =>
    !!payload.service && nsServices.has(payload.service) && centraalStop(payload.stop);

  for (let tick = 0; tick <= toTick && !run.done; tick++) {
    const { sample, events, frame } = run.step();
    const minute = sample.variables.local_minute ?? 0;
    const morning = minute >= morningStart && minute < morningEnd;
    const evening = minute >= eveningStart && minute < eveningEnd;
    if (morning) {
      for (const event of events) {
        if (event.kind === "presence.arrived" && String(event.actor).includes(".")) {
          cohortArrivals++;
          if ((event.payload as { at?: unknown }).at) cohortArrivalsWithAt++;
        }
        const stop = (event.payload as { stop?: string }).stop;
        if (event.kind === "service.boarded" && stationStop(stop)) boardedStation.add(String(event.actor));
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
      for (const agent of frame.agents) {
        if (agent.vehicleId || agent.mode !== "walk") continue;
        const at = agent.at;
        if (!at || at.length < 3) continue;
        const x = at[0]!, z = at[2]!;
        if (inForecourt(x, z) && onTramRail(x, z)) forecourtTrackWalkerSamples++;
      }
    }
    for (const event of events) {
      const transitPayload = event.payload as { service?: string; stop?: string };
      if (event.kind === "service.boarded" && morning && nsAtCentraal(transitPayload)) nsCentraalBoardedMorning++;
      if (event.kind === "service.alighted" && morning && nsAtCentraal(transitPayload)) nsCentraalAlightedMorning++;
      if (event.kind === "service.boarded" && evening && nsAtCentraal(transitPayload)) nsCentraalBoardedEvening++;
      if (event.kind === "service.alighted" && evening && nsAtCentraal(transitPayload)) nsCentraalAlightedEvening++;
    }
  }

  const report = {
    nsCentraalBoarded: nsCentraalBoardedMorning,
    nsCentraalAlighted: nsCentraalAlightedMorning,
    eveningNsCentraalBoarded: nsCentraalBoardedEvening,
    eveningNsCentraalAlighted: nsCentraalAlightedEvening,
    forecourtTrackWalkerSamples,
    boardedAtStations: boardedStation.size,
    cohortArrivals,
    cohortArrivalsWithAt,
    placeArrivalShare: cohortArrivals ? cohortArrivalsWithAt / cohortArrivals : 1,
    platformPoseShare: platformAgentTicks ? platformVisibleFrames / platformAgentTicks : 0,
    stationPlatformTicks,
    simTicks: toTick,
    minutesPerTick: perTick,
  };
  writeFileSync("/tmp/station-doors-metrics.json", JSON.stringify(report, null, 2) + "\n");
  assert.ok(platformVisibleFrames > 40, "expected visible riders boarding and waiting on platforms");
  assert.ok(platformAgentTicks === 0 || platformVisibleFrames / platformAgentTicks > 0.35, "platform riders need visible poses");
  assert.ok(cohortArrivals === 0 || cohortArrivalsWithAt / cohortArrivals > 0.95, "walker trips should end at places with a pose");
  assert.ok(nsCentraalAlightedMorning > nsCentraalBoardedMorning,
    `NS at Centraal 08:00–09:00: alightings should exceed boardings (alighted ${nsCentraalAlightedMorning}, boarded ${nsCentraalBoardedMorning})`);
  assert.ok(nsCentraalBoardedMorning > 0,
    `NS at Centraal 08:00–09:00: expect outbound boardings (boarded ${nsCentraalBoardedMorning})`);
  assert.ok(nsCentraalAlightedMorning >= 80, "Centraal morning hour should show substantial NS alighting at the hub");
  assert.ok(nsCentraalBoardedEvening > nsCentraalAlightedEvening,
    `NS at Centraal 17:00–18:00: boardings should exceed alightings (boarded ${nsCentraalBoardedEvening}, alighted ${nsCentraalAlightedEvening})`);
  assert.ok(forecourtTrackWalkerSamples === 0,
    `Centraal forecourt 08:00–09:00 should have no walker samples on tram rails (got ${forecourtTrackWalkerSamples})`);
});
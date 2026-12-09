// Headless metrics for station boarding visibility and place arrival (baseline / regression).
import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/catalog/index.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";
import { trackUnder, walkLinksOnTrack } from "./centraal-tracks-test-support.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

const simStart = 7 * 60 + 45;
const morningStart = 8 * 60;
const morningEnd = 9 * 60;
const eveningStart = 17 * 60;
const eveningEnd = 18 * 60;
const stationStop = (id: string | undefined): boolean => !!id && /centraal|station/i.test(id);
const centraalStop = (id: string | undefined): boolean => id === "centraal-station";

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
  let stationTrackWalkerSamples = 0;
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
    }
    for (const agent of frame.agents) {
      const at = agent.at;
      if (agent.vehicleId || agent.offstage || !at || at.length < 3 || (agent.mode && agent.mode !== "walk")) continue;
      if (trackUnder(at[0]!, at[2]!) !== undefined) stationTrackWalkerSamples++;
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
    stationTrackWalkerSamples,
    stationWalkLinksOnTrack: walkLinksOnTrack(),
    boardedAtStations: boardedStation.size,
    cohortArrivals,
    cohortArrivalsWithAt,
    placeArrivalShare: cohortArrivals ? cohortArrivalsWithAt / cohortArrivals : 1,
    platformPoseShare: platformAgentTicks ? platformVisibleFrames / platformAgentTicks : 0,
    stationPlatformTicks,
    simTicks: toTick,
    minutesPerTick: perTick,
  };
  // The report rides on the messages rather than a shared temp file, which another user on the machine may own.
  const seen = " " + JSON.stringify(report);
  assert.ok(platformVisibleFrames > 40, "expected visible riders boarding and waiting on platforms" + seen);
  assert.ok(platformAgentTicks === 0 || platformVisibleFrames / platformAgentTicks > 0.35, "platform riders need visible poses" + seen);
  assert.ok(cohortArrivals === 0 || cohortArrivalsWithAt / cohortArrivals > 0.95, "walker trips should end at places with a pose" + seen);
  assert.ok(nsCentraalAlightedMorning > nsCentraalBoardedMorning,
    `NS at Centraal 08:00–09:00: alightings should exceed boardings (alighted ${nsCentraalAlightedMorning}, boarded ${nsCentraalBoardedMorning})`);
  assert.ok(nsCentraalBoardedMorning > 0,
    `NS at Centraal 08:00–09:00: expect outbound boardings (boarded ${nsCentraalBoardedMorning})`);
  assert.ok(nsCentraalAlightedMorning >= 80, "Centraal morning hour should show substantial NS alighting at the hub");
  assert.ok(nsCentraalBoardedEvening > nsCentraalAlightedEvening,
    `NS at Centraal 17:00–18:00: boardings should exceed alightings (boarded ${nsCentraalBoardedEvening}, alighted ${nsCentraalAlightedEvening})`);
  // The check sees the NS track under the Sprinter at its Centraal stop, and the platform beside it as clear.
  assert.notEqual(trackUnder(226.7, -269.7), undefined, "the NS track at Centraal counts as track");
  assert.equal(trackUnder(226.7 + 2 * Math.sin(0.5403), -269.7 - 2 * Math.cos(0.5403)), undefined, "its platform does not");
  assert.equal(report.stationTrackWalkerSamples, 0, "no walker at Centraal may stand on its tracks");
  assert.equal(report.stationWalkLinksOnTrack, 0, "no walk link at Centraal may run along its tracks");
});
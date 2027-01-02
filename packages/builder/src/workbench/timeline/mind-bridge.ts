// Between the live clock and a mind run: passes moves to the world worker and tells the minds where everyone is and what time it is after each frame.
import { civicMoment, civicRoles, civicView, groupMeetings, ownChoice, ruleSentence, type Society } from "@noopolis/model";
import { householdActivity, householdSleep, isMindControlled, mindHomeRoom, mindSleepOverride, noteMindSimTime } from "../../worlds/contract/index.ts";
import * as React from "react";
import { LIVE_SKY_EVENT, liveSky, replayTick, withSteeredAgents } from "../shared/index.ts";
import { boardingLines, isBodyAct, travelReceipts, type SessionInput } from "../../simulation/live/index.ts";
import { frameTime, type FrameReply } from "./live-log.ts";
import { createEncounterTracker, placeBuildings, type LiveNearby } from "./live-encounters.ts";

/** A rider's line, vehicle, boarding stop and walk stage, and the stop its vehicle stands at. */
export interface LiveRiding { line: string; vehicle?: string; board?: string; stop?: string; stage?: string }
export interface LiveWhereabouts { sleeping?: boolean; activity?: string; id: string; place?: string; from?: string; to?: string; moving: boolean; progress?: number; y?: number; riding?: LiveRiding; waiting?: true; nearby?: LiveNearby[] }

/** Passes the minds' moves to the world worker and tells them where everyone is after each frame. */
export function useMindBridge(worker: React.RefObject<Worker | null>, project: Society, output: FrameReply | null, input: SessionInput | undefined, speed = 1): void {
  const projectId = project.id;
  React.useEffect(() => {
    const onGo = (event: Event): void => {
      if (event instanceof CustomEvent && isBodyAct(event.detail)) worker.current?.postMessage({ type: "act", acts: [event.detail] });
    };
    window.addEventListener("noopolis-mind-go", onGo);
    return () => window.removeEventListener("noopolis-mind-go", onGo);
  }, [worker]);
  const asleep = React.useMemo(() => householdSleep(project), [project]);
  const activityOf = React.useMemo(() => householdActivity(project), [project]);
  const tracker = React.useMemo(() => createEncounterTracker(project, undefined, input?.places), [project, input?.places]);
  const buildings = React.useMemo(() => placeBuildings(project, input?.places), [project, input?.places]);
  const transit = React.useMemo(() => (input ? boardingLines(input) : undefined), [input]);
  React.useEffect(() => {
    if (!output || !input) return;
    const minute = output.localMinute ?? input.settings.startMinute + output.simTime / 60;
    const stops = new Map((output.frame.vehicles ?? []).map((vehicle) => [vehicle.id, vehicle.stop]));
    const sleepingIds = new Set(output.frame.agents.filter((agent) => {
      const ov = mindSleepOverride(agent.id);
      const isSleeping = ov !== undefined ? ov : asleep(agent.id, agent.place, minute);
      return (agent.place || !agent.to) && isSleeping;
    }).map((agent) => agent.id));
    if (output.before) tracker.detect(output.before.agents, new Set(), output.before.tick);
    const encounters = tracker.detect(output.frame.agents, sleepingIds, output.frame.tick);
    const agents: LiveWhereabouts[] = output.frame.agents.map((agent) => {
      const moving = agent.place === undefined && agent.to !== undefined;
      const sleeping = sleepingIds.has(agent.id);
      const mindRoom = !moving && !sleeping && agent.place ? mindHomeRoom(agent.id, agent.place) : undefined;
      const act = isMindControlled(agent.id) ? mindRoom : mindRoom ?? (!moving && !sleeping && (agent.place || !agent.to) ? activityOf(agent.id, agent.place, minute) : undefined);
      const near = encounters.get(agent.id);
      return {
        ...(sleeping && { sleeping: true }),
        ...(act && act !== "day" && { activity: act }),
        nearby: near ?? [],
        id: agent.id, moving,
        ...(agent.awaitingEntry && { waiting: true as const }),
        ...(agent.place !== undefined && { place: agent.place }), ...(agent.from !== undefined && { from: agent.from }),
        ...(agent.to !== undefined && { to: agent.to }), ...(agent.progress !== undefined && { progress: agent.progress }),
        ...(agent.at?.[1] !== undefined && { y: Math.round(agent.at[1] * 100) / 100 }),
        ...(agent.service && { riding: {
          line: agent.service, ...(agent.vehicleId && { vehicle: agent.vehicleId }), ...(agent.board && { board: agent.board }), ...(agent.stage && { stage: agent.stage }),
          ...(agent.vehicleId && stops.get(agent.vehicleId) && { stop: stops.get(agent.vehicleId) as string }),
        } }),
      };
    });
    // How each person is doing, for the Measure instruments (mood and health): only these two numbers.
    const vitals = output.frame.vitals && Object.fromEntries(Object.entries(output.frame.vitals).map(([id, v]) => [id, { mood: v.mood, energy: v.energy, hunger: v.hunger }]));
    const tickMinutes = input.minutesPerTick;
    // The weather outdoors, for how a mind's clothes feel: air temperature and the rain and wind levels.
    const sky = output.frame.weather;
    const weather = sky && { rain: sky.rain, wind: sky.wind, ...(sky.temperature !== undefined && { temperature: sky.temperature }) };
    // The rulebook now: every rule in force, who must be home, which places are shut and who has a group meeting,
    // from the session's clock.
    const moment = civicMoment(input.settings.startMinute + output.frame.tick * (input.minutesPerTick ?? 1 / 60));
    const civic = (project.civics || groupMeetings(project).length > 0) && civicView(project, moment, (rule) => ruleSentence(rule, civicRoles(project)));
    // The whole sky for the weather office's forecast pages (world pane), apart from what minds see: every reading, the
    // daylight level and the clock's day and minute.
    const light = output.frame.daylight?.light;
    if (sky) window.dispatchEvent(new CustomEvent(LIVE_SKY_EVENT, { detail: liveSky(projectId, output.frame.tick, input.settings.startMinute, input.minutesPerTick, sky, light) }));
    const tick = output.frame.tick, time = frameTime(output, input) ?? "";
    const simTimeSec = Number.isFinite(output.simTime) ? input.settings.startMinute * 60 + output.simTime : (moment.day * 1440 + moment.minute) * 60;
    if (replayTick(projectId) === undefined) noteMindSimTime(simTimeSec); // a replay shows its own moment
    const travel = travelReceipts(output.actResults);
    const send = (): void => { window.dispatchEvent(new CustomEvent("noopolis-live-frame", { detail: { projectId, tick, time, simTimeSec, simRate: speed, agents, transit, moment, ...(travel.length && { travel }),
      ...(Object.keys(buildings).length && { buildings }), ...(vitals && { vitals }), ...(tickMinutes && { tickMinutes }), ...(weather && { weather }), ...(civic && { civic }) } })); };
    // A panel that opens after the frame (the Systems camera wall) asks for the newest one, so a paused world still shows.
    send();
    window.addEventListener("noopolis-live-frame-request", send);
    return () => window.removeEventListener("noopolis-live-frame-request", send);
  }, [output, input, projectId, transit, asleep, activityOf, tracker, buildings, speed]);
}

/** The society as the live world runs it, with the agents its minds steer named in the session. */
export const useSteeredProject = (project: Society): Society => React.useMemo(() => withSteeredAgents(project), [project, ownChoice(project)]);

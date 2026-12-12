// Between the live clock and a mind run: passes moves to the world worker and tells the minds where everyone is and what time it is after each frame.
import { civicMoment, householdMeals, type Person, civicRoles, civicView, groupMeetings, ruleSentence, type Society } from "@noopolis/model";
import { homeActivity } from "../../worlds/contract/index.ts";
import * as React from "react";
import { withSteeredAgents } from "../shared/index.ts";
import { boardingLines, isBodyAct, type SessionInput } from "../../simulation/live/index.ts";
import { frameTime, type FrameReply } from "./live-log.ts";

/** A rider's line, vehicle, boarding stop and walk stage, and the stop its vehicle stands at. */
export interface LiveRiding { line: string; vehicle: string; board?: string; stop?: string; stage?: string }
export interface LiveWhereabouts { sleeping?: boolean; id: string; place?: string; from?: string; to?: string; moving: boolean; progress?: number; riding?: LiveRiding }

/** Passes the minds' moves to the world worker and tells them where everyone is after each frame. */
export function useMindBridge(worker: React.RefObject<Worker | null>, project: Society, output: FrameReply | null, input: SessionInput | undefined): void {
  const projectId = project.id;
  React.useEffect(() => {
    const onGo = (event: Event): void => {
      if (event instanceof CustomEvent && isBodyAct(event.detail)) worker.current?.postMessage({ type: "act", acts: [event.detail] });
    };
    window.addEventListener("noopolis-mind-go", onGo);
    return () => window.removeEventListener("noopolis-mind-go", onGo);
  }, [worker]);
  const asleep = React.useMemo(() => {
    const meals = householdMeals(project), homes = new Map(project.teams.filter(t => meals.has(t.id))
      .map(t => [t.id, { kind: "house", members: [] as Person[], moments: t.homeDay?.moments }]));
    for (const person of project.people) for (const id of person.teamIds) homes.get(id)?.members.push(person);
    return (place: string | undefined, id: string, minute: number): boolean => {
      if (!place) return false;
      const home = homes.get(place);
      if (!home) return false;
      const activity = homeActivity(home, id, minute, meals.get(place), home.moments);
      return activity === "sleep" || activity === "nap";
    };
  }, [project]);
  const transit = React.useMemo(() => (input ? boardingLines(input) : undefined), [input]);
  React.useEffect(() => {
    if (!output || !input) return;
    const minute = output.localMinute ?? input.settings.startMinute + output.simTime / 60;
    const stops = new Map((output.frame.vehicles ?? []).map((vehicle) => [vehicle.id, vehicle.stop]));
    const agents: LiveWhereabouts[] = output.frame.agents.map((agent) => ({
      ...(asleep(agent.place, agent.id, minute) && { sleeping: true }),
      id: agent.id, moving: agent.place === undefined && agent.to !== undefined,
      ...(agent.place !== undefined && { place: agent.place }), ...(agent.from !== undefined && { from: agent.from }),
      ...(agent.to !== undefined && { to: agent.to }), ...(agent.progress !== undefined && { progress: agent.progress }),
      ...(agent.service && agent.vehicleId && { riding: {
        line: agent.service, vehicle: agent.vehicleId, ...(agent.board && { board: agent.board }), ...(agent.stage && { stage: agent.stage }),
        ...(stops.get(agent.vehicleId) && { stop: stops.get(agent.vehicleId) as string }),
      } }),
    }));
    // The weather outdoors, for how a mind's clothes feel: air temperature and the rain and wind levels.
    const sky = output.frame.weather;
    const weather = sky && { rain: sky.rain, wind: sky.wind, ...(sky.temperature !== undefined && { temperature: sky.temperature }) };
    // The rulebook now: every rule in force, who must be home, which places are shut and who has a group meeting,
    // from the session's clock.
    const moment = civicMoment(input.settings.startMinute + output.frame.tick * (input.minutesPerTick ?? 1 / 60));
    const civic = (project.civics || groupMeetings(project).length > 0) && civicView(project, moment, (rule) => ruleSentence(rule, civicRoles(project)));
    window.dispatchEvent(new CustomEvent("noopolis-live-frame", { detail: { projectId, tick: output.frame.tick, time: frameTime(output, input) ?? "", agents, transit, moment,
      ...(weather && { weather }), ...(civic && { civic }) } }));
  }, [output, input, projectId, transit, asleep]);
}

/** The society as the live world runs it, with the agents its minds steer named in the session. */
export const useSteeredProject = (project: Society): Society => React.useMemo(() => withSteeredAgents(project), [project]);

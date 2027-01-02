import {
  boardingLines, createEncounterTracker, encounterMetersPerUnit, liveSessionFiles, MAX_WORLD_TICKS, placeBuildings, sessionInput, travelReceipts,
  type LiveStep, type SessionInput,
} from "../src/simulation/live/index.ts";
import { householdActivity, householdSleep } from "../src/worlds/contract/index.ts";
import {
  agentBody, homeRoomForArea, openPlanHome, placeSetup, civicMoment, civicRoles, civicView, clockTime, compileProject, groupMeetings, isStationary,
  ruleSentence, type Society,
} from "@noopolis/model";
import type { SocietyEvent } from "./society-events.ts";
import type { MindConfigInput } from "./society-mind-config.ts";
import type { WorldObservation } from "./society-observation.ts";

interface ClockSettings {
  mindConfig?: MindConfigInput | undefined;
  simSecondsPerTick?: number;
  ticks?: number;
  days?: number;
  startMinute?: number;
}
export function compileSocietyClock(project: Society, options: ClockSettings, seed: string) {
  const agents = project.people.filter((person) => person.mind && !isStationary(person)
    && (options.mindConfig?.personal || agentBody(project, person) !== "mechanical" || (person.mind.rules ?? "deterministic") === "stochastic"))
    .map((person) => person.id).sort();
  const liveSession = { ...project.liveSession, ...(agents.length && { agents }), ...(options.mindConfig?.personal && { ownChoice: true }) };
  const seconds = options.simSecondsPerTick ?? (options.days !== undefined ? 60 : undefined);
  if (seconds !== undefined) liveSession.simSecondsPerTick = seconds;
  if (options.startMinute !== undefined) liveSession.startMinute = options.startMinute;
  if (options.ticks !== undefined) liveSession.ticks = options.ticks;
  const compiled = compileProject({ ...project, liveSession }, liveSessionFiles);
  const settings = compiled["live-session.json"];
  if (typeof settings !== "string") throw Error("This design has no live session.");
  const input = sessionInput(compiled);
  const simSecondsPerTick = (input.minutesPerTick ?? 1 / 60) * 60;
  const totalTicks = options.ticks ?? Math.ceil((options.days ?? 1) * 86400 / simSecondsPerTick);
  if (!Number.isSafeInteger(totalTicks) || totalTicks < 1 || totalTicks > MAX_WORLD_TICKS)
    throw Error("Use a session length of 1 to " + MAX_WORLD_TICKS + " ticks.");
  input.seed = seed;
  input.settings.ticks = totalTicks;
  delete input.settings.passTicks;
  return { settings, input, simSecondsPerTick, totalTicks };
}

/** Same clock, rooms, transit and rules the workbench sends to the mind worker. */
function observations(project: Society, input: SessionInput, asleep: ReturnType<typeof householdSleep>): (step: LiveStep) => WorldObservation {
  const activityOf = householdActivity(project), autonomous = mindIds(project);
  const transit = boardingLines(input);
  const tracker = createEncounterTracker(project, undefined, input.places);
  const buildings = placeBuildings(project, input.places);
  const hasCivic = project.civics || groupMeetings(project).length > 0;
  const roles = civicRoles(project);
  return ({ frame, sample, actResults }) => {
    const travel = travelReceipts(actResults);
    const moment = civicMoment(input.settings.startMinute + frame.tick * (input.minutesPerTick ?? 1 / 60));
    const local = frame.daylight?.minute ?? sample.variables.local_minute ?? input.settings.startMinute + sample.sim_time / 60;
    const minute = Math.floor(local % 1440);
    const stops = new Map(frame.vehicles?.map((vehicle) => [vehicle.id, vehicle.stop]));
    const sleepingIds = new Set(frame.agents.filter(a => (a.place || !a.to) && asleep(a.id, a.place, local)).map(a => a.id));
    const encounters = tracker.detect(frame.agents, sleepingIds, frame.tick);
    const agents = frame.agents.map(({ id, place, from, to, progress, at, awaitingEntry, service, vehicleId, board, stage }) => {
      const moving = place === undefined && to !== undefined;
      const sleeping = sleepingIds.has(id), near = encounters.get(id);
      const activity = !moving && !sleeping && !autonomous.has(id) ? activityOf(id, place, local) : undefined;
      return {
        id, moving, nearby: near ?? [], ...(sleeping && { sleeping: true }),
        ...(at?.[1] !== undefined && { y: Math.round(at[1] * 100) / 100 }),
        ...(activity && !["day", "living", "kitchen", "bedroom"].includes(activity) && { activity }),
        ...(place !== undefined && { place }), ...(from !== undefined && { from }), ...(to !== undefined && { to }),
        ...(progress !== undefined && { progress }), ...(awaitingEntry && { waiting: true }),
        ...(service && { riding: { line: service, board, stage, ...(vehicleId && { vehicle: vehicleId, stop: stops.get(vehicleId) }) } }),
      };
    });
    const sky = frame.weather;
    const weather = sky && { rain: sky.rain, wind: sky.wind, ...(sky.temperature !== undefined && { temperature: sky.temperature }) };
    const civic = hasCivic && civicView(project, moment, (rule) => ruleSentence(rule, roles));
    const simSec = Math.round((input.minutesPerTick ?? 1 / 60) * 60);
    const simTimeSec = Number.isFinite(sample.sim_time) ? input.settings.startMinute * 60 + sample.sim_time : (moment.day * 1440 + moment.minute) * 60;
    return { tick: frame.tick, ...(travel.length && { travel }), time: clockTime(minute), day: moment.day, minute, simSecondsPerTick: simSec, simTimeSec, agents, transit, ...(Object.keys(buildings).length && { buildings }), ...(weather && { weather }), ...(civic && { civic }) };
  };
}

const mindIds = (project: Society) => new Set(project.people.filter(p => agentBody(project, p) === "llm").map(p => p.id));
const ROOM_OF_ACTIVITY: Readonly<Record<string, string>> = {
  sleep: "bedroom", nap: "bedroom", bedroom: "bedroom", read: "bedroom", bath: "bathroom", kitchen: "kitchen", cook: "kitchen",
  work: "kitchen", eat: "kitchen", stove: "kitchen", fridge: "kitchen", sink: "kitchen", tinker: "kitchen",
};

/** What each body is doing indoors, for the recorded frames: a mind's own room, act and sleep first, its household's day otherwise. */
export function indoorRecorder(project: Society) {
  const metersPerWorldUnit = encounterMetersPerUnit(project);
  const dayActivity = householdActivity(project), daySleep = householdSleep(project), autonomous = mindIds(project);
  const homes = new Set(project.teams.filter((team) => team.groupType === "Household").map((team) => team.id));
  const studios = new Set(project.teams.filter(t => homes.has(t.id) && openPlanHome(placeSetup(t.bundles ?? []))).map(t => t.id));
  const rooms = new Map<string, { place: string; room: string }>(), sleeping = new Map<string, boolean>();
  const acts = new Map<string, { place: string; room: string; activity: string; untilSec: number; taskId: string }>();
  let nowSec = 0;
  // The household supplies an initial condition. Later observation and
  // recording must agree with the resident's own sleep and wake events.
  const sleepAt: typeof daySleep = (id, place, minute) => sleeping.get(id) ?? daySleep(id, place, minute);
  return {
    observations: (input: SessionInput) => observations(project, input, sleepAt),
    at(simTimeSec: number): void { nowSec = simTimeSec; },
    note(event: SocietyEvent): void {
      if (event.kind === "spot") {
        rooms.set(event.agent, event);
        if (acts.get(event.agent)?.room !== event.room) acts.delete(event.agent);
      } else if (event.kind === "sleep") {
        sleeping.set(event.agent, event.asleep);
        if (event.asleep) { rooms.delete(event.agent); acts.delete(event.agent); }
      } else if (event.kind === "home-action") {
        if (!event.durationSec) { if (acts.get(event.agent)?.taskId===event.taskId) acts.delete(event.agent); return; }
        const { place, room } = event;
        // A shelf or a work desk outside a home is not a room. The body stays where it walked.
        if (room) rooms.set(event.agent, { place, room });
        acts.set(event.agent, { place, room, taskId: event.taskId, activity: (event.action + " " + event.prop).trim(), untilSec: nowSec + event.durationSec });
      }
    },
    /** The frame with `room`, `sleeping` and `activity` on every agent; null where a body on the move has none. */
    frame(frame: LiveStep["frame"], minute: number) {
      return {
        ...frame, metersPerWorldUnit,
        agents: frame.agents.map((agent) => {
          const { id, place } = agent;
          if (place === undefined) return { ...agent, room: null, sleeping: false, activity: agent.to === undefined ? null : "walking" };
          const asleep = sleepAt(id, place, minute);
          const own = rooms.get(id), act = acts.get(id), routine = homes.has(place) && !autonomous.has(id) ? dayActivity(id, place, minute) : undefined;
          const zone = asleep ? "bedroom" : own?.place === place ? own.room : routine ? ROOM_OF_ACTIVITY[routine] ?? "living room" : null;
          const room = homeRoomForArea(zone ?? undefined, studios.has(place)) ?? null;
          const doing = act?.place === place && act.untilSec > nowSec ? act.activity : null;
          return { ...agent, room, ...(zone && room !== zone && { zone }), sleeping: asleep, ...(doing && act && { taskId: act.taskId }), activity: asleep ? "sleep" : doing ?? (sleeping.has(id) ? null : routine ?? null) };
        }),
      };
    },
  };
}

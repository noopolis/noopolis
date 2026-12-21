// Deterministic fictional simulated policing over Noopolis civic roles, rules and named locations.
// Simulated cameras emit structured reports from simulated events only (no real cameras, no imagery analysis,
// no force, no real-world tracking). Officers read reports only from assigned cameras, never see hidden ground
// truth, verify in person at the location, treat a missed visit as no evidence with no punishment from a stale
// sighting, and may offer a nonviolent escort to a police station only when confirmed and authorized.
import type { Person, Society, Team } from "../project/schema.ts";
import { appliesTo } from "./civics-effects.ts";
import { mayAct } from "./civics-rules.ts";
import {
  policeStationPlaceKinds,
  type CivicRule,
  type IncidentRuleBinding,
  type LocationCamera,
  type SimulatedActivityKind,
} from "./civics-schema.ts";

type PolicingProject = Pick<Society, "teams" | "people" | "civics">;

/** A simulated behavior/event occurring at a named location on a tick. Never a permanent identity. */
export interface SimulatedWorldActivity {
  id: string;
  tick: number;
  place: string;
  actor: string;
  activity: SimulatedActivityKind;
  /** Optional simulated misread: cameras at this place report this activity even though the actual event is nonviolating. */
  misreadAs?: SimulatedActivityKind | undefined;
}

/** What a simulated camera reports to assigned officers. Contains no hidden ground truth or future plans. */
export interface SimulatedCameraReport {
  id: string;
  cameraId: string;
  place: string;
  tick: number;
  reportedActivity: SimulatedActivityKind;
  ruleId: string;
  subject: string;
}

/** Who is present at a named location on a tick and what simulated activity they are doing right then. */
export interface SimulatedPresence {
  actor: string;
  place: string;
  activity: SimulatedActivityKind;
}

/** Simulated world presence snapshot at a single tick. */
export interface WorldTickSnapshot {
  tick: number;
  present: readonly SimulatedPresence[];
}

export type PoliceVisitOutcome =
  | "escort-offered"
  | "confirmed-no-escort"
  | "false-positive-cleared"
  | "no-evidence"
  | "unauthorized"
  | "rule-not-in-force";

/** A strictly nonviolent escort offer to a simulated police station after in-person confirmation. */
export interface NonviolentEscortOffer {
  officer: string;
  subject: string;
  fromPlace: string;
  station: string;
  ruleId: string;
  nonviolent: true;
  forceUsed: false;
}

/** The deterministic outcome of an officer visiting a location to verify a camera report. */
export interface PoliceVisitResult {
  officer: string;
  reportId: string;
  cameraId: string;
  place: string;
  reportTick: number;
  arrivalTick: number;
  subject: string;
  outcome: PoliceVisitOutcome;
  evidence: "confirmed-in-person" | "cleared-in-person" | "none";
  punishment: "none";
  escortOffer?: NonviolentEscortOffer | undefined;
  note: string;
}

/** All simulated cameras configured at a named simulation location. */
export function camerasAtPlace(project: Pick<Society, "civics">, place: string): LocationCamera[] {
  return (project.civics?.policing?.cameras ?? []).filter((camera) => camera.place === place);
}

/** The simulated camera ids an officer is authorized and assigned to read. */
export function assignedCameraIds(project: PolicingProject, officerId: string): string[] {
  const officer = project.people.find((person) => person.id === officerId);
  if (!officer || !mayAct(project, officer, "enforce")) return [];
  const assignment = project.civics?.policing?.assignments.find((entry) => entry.officer === officerId);
  if (!assignment) return [];
  const valid = new Set((project.civics?.policing?.cameras ?? []).map((camera) => camera.id));
  return assignment.cameraIds.filter((id) => valid.has(id));
}

/** Filters simulated camera reports to only those from cameras assigned to `officerId`. */
export function readAssignedCameraReports(
  project: PolicingProject,
  officerId: string,
  reports: readonly SimulatedCameraReport[],
): SimulatedCameraReport[] {
  const allowed = new Set(assignedCameraIds(project, officerId));
  if (!allowed.size) return [];
  return reports.filter((report) => allowed.has(report.cameraId));
}

/** Resolves the police station a confirmed, authorized officer may offer a nonviolent escort to. */
export function resolvePoliceStation(project: PolicingProject, officer: Pick<Person, "teamIds">): Team | undefined {
  const configuredId = project.civics?.policing?.station;
  if (configuredId) {
    return project.teams.find((team) => team.id === configuredId && policeStationPlaceKinds.includes(team.buildingUse ?? ""));
  }
  const stations = project.teams.filter((team) => policeStationPlaceKinds.includes(team.buildingUse ?? ""));
  return stations.find((team) => officer.teamIds.includes(team.id)) ?? stations[0];
}

function bindingApplies(binding: IncidentRuleBinding, place: string, activity: SimulatedActivityKind): boolean {
  if (binding.activity !== activity) return false;
  return !binding.places?.length || binding.places.includes(place);
}

/** Matches an explicit in-world rule in force for a simulated activity by `person` at `place`. */
export function matchingIncidentRule(
  project: Pick<Society, "civics">,
  activeRules: readonly CivicRule[],
  person: Pick<Person, "civicRole">,
  place: string,
  activity: SimulatedActivityKind,
): { rule: CivicRule; escortAuthorized: boolean } | undefined {
  const bindings = project.civics?.policing?.incidentRules ?? [];
  const byId = new Map(activeRules.map((rule) => [rule.id, rule]));
  for (const binding of bindings) {
    if (!bindingApplies(binding, place, activity)) continue;
    const rule = byId.get(binding.ruleId);
    if (rule && appliesTo(rule, person)) return { rule, escortAuthorized: binding.escortAuthorized };
  }
  return undefined;
}

/**
 * Generates simulated camera reports from simulated world activities.
 * Nonviolating activities produce no report unless explicitly marked with a simulated `misreadAs` false positive.
 * Output reports contain only camera-observable metadata and never hidden ground truth.
 */
export function generateCameraReports(
  project: PolicingProject,
  activeRules: readonly CivicRule[],
  activities: readonly SimulatedWorldActivity[],
): SimulatedCameraReport[] {
  const people = new Map(project.people.map((person) => [person.id, person]));
  const reports: SimulatedCameraReport[] = [];
  for (const event of activities) {
    const actor = people.get(event.actor);
    if (!actor) continue;
    const cameras = camerasAtPlace(project, event.place);
    if (!cameras.length) continue;
    const observedKind = event.misreadAs ?? event.activity;
    const match = matchingIncidentRule(project, activeRules, actor, event.place, observedKind);
    if (!match) continue;
    for (const camera of cameras) {
      reports.push({
        id: event.id + ":" + camera.id,
        cameraId: camera.id,
        place: event.place,
        tick: event.tick,
        reportedActivity: observedKind,
        ruleId: match.rule.id,
        subject: event.actor,
      });
    }
  }
  return reports;
}

/**
 * Simulates an officer visiting `report.place` at `arrivalSnapshot.tick` to verify a camera report in person.
 * The officer sees only what is present at `report.place` on arrival, never hidden ground truth or prior plans.
 * A missed visit (such as a resident changing their plan before arrival) is treated as no evidence with no punishment.
 */
export function verifyCameraReport(
  project: PolicingProject,
  activeRules: readonly CivicRule[],
  officerId: string,
  report: SimulatedCameraReport,
  arrivalSnapshot: WorldTickSnapshot,
): PoliceVisitResult {
  const base = {
    officer: officerId,
    reportId: report.id,
    cameraId: report.cameraId,
    place: report.place,
    reportTick: report.tick,
    arrivalTick: arrivalSnapshot.tick,
    subject: report.subject,
    punishment: "none" as const,
  };
  const officer = project.people.find((person) => person.id === officerId);
  const allowedCameras = assignedCameraIds(project, officerId);
  if (!officer || !allowedCameras.includes(report.cameraId)) {
    return {
      ...base,
      outcome: "unauthorized",
      evidence: "none",
      note: "Officer is not authorized to act on reports from camera " + report.cameraId + ".",
    };
  }
  if (!activeRules.some((rule) => rule.id === report.ruleId)) {
    return {
      ...base,
      outcome: "rule-not-in-force",
      evidence: "none",
      note: "Rule " + report.ruleId + " is not in force on arrival.",
    };
  }
  const subject = project.people.find((person) => person.id === report.subject);
  const localPresence = arrivalSnapshot.present.find(
    (entry) => entry.place === report.place && entry.actor === report.subject,
  );
  if (!subject || !localPresence) {
    return {
      ...base,
      outcome: "no-evidence",
      evidence: "none",
      note: "Subject was not present at " + report.place + " on arrival; stale sighting yields no evidence and no punishment.",
    };
  }
  const confirmed = matchingIncidentRule(project, activeRules, subject, report.place, localPresence.activity);
  if (!confirmed || confirmed.rule.id !== report.ruleId || localPresence.activity !== report.reportedActivity) {
    return {
      ...base,
      outcome: "false-positive-cleared",
      evidence: "cleared-in-person",
      note: "In-person verification found nonviolating activity (" + localPresence.activity + "); cleared with no action.",
    };
  }
  const station = resolvePoliceStation(project, officer);
  if (confirmed.escortAuthorized && station) {
    return {
      ...base,
      outcome: "escort-offered",
      evidence: "confirmed-in-person",
      escortOffer: {
        officer: officerId,
        subject: report.subject,
        fromPlace: report.place,
        station: station.id,
        ruleId: confirmed.rule.id,
        nonviolent: true,
        forceUsed: false,
      },
      note: "Confirmed violation of " + confirmed.rule.title + " in person; offered nonviolent escort to " + station.name + ".",
    };
  }
  return {
    ...base,
    outcome: "confirmed-no-escort",
    evidence: "confirmed-in-person",
    note: "Confirmed violation of " + confirmed.rule.title + " in person; escort not authorized or no station available.",
  };
}

/**
 * Runs a deterministic dispatch pass for one officer: generates camera reports from simulated activities,
 * restricts the officer to assigned cameras only, and verifies each visible report at `report.tick + travelTicks`.
 */
export function runOfficerDispatch(
  project: PolicingProject,
  activeRules: readonly CivicRule[],
  officerId: string,
  activities: readonly SimulatedWorldActivity[],
  snapshots: readonly WorldTickSnapshot[],
  travelTicks = 2,
): { reports: SimulatedCameraReport[]; visits: PoliceVisitResult[] } {
  const allReports = generateCameraReports(project, activeRules, activities);
  const reports = readAssignedCameraReports(project, officerId, allReports);
  const byTick = new Map(snapshots.map((snapshot) => [snapshot.tick, snapshot]));
  const visits = reports.map((report) => {
    const arrivalTick = report.tick + Math.max(0, Math.floor(travelTicks));
    const snapshot = byTick.get(arrivalTick) ?? { tick: arrivalTick, present: [] };
    return verifyCameraReport(project, activeRules, officerId, report, snapshot);
  });
  return { reports, visits };
}

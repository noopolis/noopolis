// Deterministic reconstruction of a group member's day from the recorded flow snapshot.
// A place code is one based. Zero means the member is travelling.
import { seededDraw } from "../project/clothing.ts";

export interface PopulationWalk {
  members: string[];
  start: string;
  to: string;
  anchors: Record<string, string>;
  path: number[];
  approach: number[];
}

export interface PopulationDay {
  version: 1;
  walks: PopulationWalk[];
  places: string[];
  stays: Record<string, string>;
  bindings: Record<string, Record<string, string>>;
  clock?: { seed: string; minute: number; roles: Record<string, string>; purposes?: Record<string, string>; uses: Record<string, string> };
}

export function crowdMember(day: PopulationDay, id: string) {
  const dot = id.lastIndexOf("."), group = id.slice(0, dot), index = Number(id.slice(dot + 1));
  const anchors = day.bindings[group];
  const place = (row?: string) => row ? day.places[row.charCodeAt(index) - 1] : undefined;
  const home = place(anchors?.["home"]), work = place(anchors?.["work"]);
  const role = day.clock?.roles[group] ?? day.clock?.roles[group.replace(/-riders$/, "")] ?? day.clock?.roles[group.replace(/-[a-z]+-riders$/, "")] ?? group;
  const purpose = day.clock?.purposes?.[role] ?? "work";
  return { id, home, work, role, purpose, at: place(day.stays[group]) };
}

export const SHIFT_MINUTES = 15;

/** Stateless random draws keyed by a saved run seed. Only one incidental memory is due per day. */
export function dailyMemory(seed: string, id: string, minute: number) {
  const day = Math.floor(minute / 1440);
  const due = Math.floor(seededDraw(seed, id + ":due:" + day) * 96) * SHIFT_MINUTES;
  const recent = minute - day * 1440 >= due;
  const last = recent ? day : day - 1;
  const incident = seededDraw(seed, id + ":incident:" + last);
  return {
    yesterday: shiftOutcome(seed, id, day * 96 - 1),
    memory: incident < 0.3 ? "busy counter" : incident < 0.6 ? "crowded bench" : "quiet break",
    since: last * 1440 + Math.floor(seededDraw(seed, id + ":due:" + last) * 96) * SHIFT_MINUTES,
  };
}

export function shiftOutcome(seed: string, id: string, slot: number) {
  const roll = seededDraw(seed, id + ":shift:" + slot);
  return roll < 0.08 ? "failure" : roll < 0.55 ? "sale" : "success";
}

/** Each operation has four recorded phases, expanded only when somebody observes the member. */
export function memberTask(day: PopulationDay, id: string, minute: number) {
  const { work, home, at, role, purpose } = crowdMember(day, id);
  const seed = day.clock?.seed ?? "", memory = dailyMemory(seed, id, minute);
  const outcome = shiftOutcome(seed, id, Math.floor(minute / SHIFT_MINUTES));
  const use = at && day.clock?.uses[at];
  const check = memory.yesterday === "failure" || memory.memory === "busy counter";
  const actions = at === home ? ["resting", "reading", "resting", "eating"]
    : use === "park" ? [memory.memory === "crowded bench" ? "standing" : "sitting", "reading", "watching", "resting"]
    : at === work && purpose === "school" ? ["reading", "writing", "reading", "studying"]
    : at !== work || purpose !== "work" ? ["browsing", "waiting", "shopping", "browsing"]
    : role.includes("cashier") ? ["taking", "scanning", check ? "checking" : "packing", outcome === "failure" ? "retrying" : "handing"]
    : use === "bank" ? ["serving", "checking", "writing", outcome === "failure" ? "retrying" : "handing"]
    : ["working", check ? "checking" : "sorting", "writing", "working"];
  const phase = Math.floor(minute * 12 + seededDraw(seed, id) * 4) % 4;
  return { activity: actions[phase]!, phase, memory, outcome };
}

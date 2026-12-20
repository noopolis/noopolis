// Saved What if moments: a paused tick of one run that a branch can start from later, after a reload too, without
// moving the clock back. Each keeps what a branch checks the arms against: the run it came from, the tick and its clock
// minute, the digest of the frame drawn then, who stood at each place and the run's money at that tick. A moment is kept
// per project and used only while the project runs the same run; arm A must still rebuild its frame to the coordinate.
import { liveMoneyOf, type LiveMoney } from "../../simulation/live/index.ts";

export interface BranchMoment {
  run: string;
  session: number;
  tick: number;
  minute: number;
  digest: string;
  /** Who stood in a place, by place id, in the frame drawn at the tick. */
  present: Record<string, string[]>;
  /** The run's money at the tick, when it has Banking. */
  money?: LiveMoney;
}

const KEY = "noopolis.whatif.moments.v1.";
const KEEP = 6;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const names = (value: unknown): string[] | undefined => (Array.isArray(value) && value.every((id) => typeof id === "string") ? value : undefined);

/** A stored moment read back, or undefined when any part a branch relies on is missing or does not agree. */
export function parseMoment(value: unknown): BranchMoment | undefined {
  if (!isRecord(value)) return undefined;
  const { run, session, tick, minute, digest, present, money } = value;
  if (typeof run !== "string" || !run || typeof digest !== "string" || !digest) return undefined;
  if (!Number.isSafeInteger(session) || !Number.isSafeInteger(tick) || (tick as number) < 0 || typeof minute !== "number" || !Number.isFinite(minute)) return undefined;
  if (!isRecord(present)) return undefined;
  const places = Object.entries(present).map(([place, ids]) => [place, names(ids)] as const);
  if (places.some(([, ids]) => !ids)) return undefined;
  const cash = money === undefined ? undefined : liveMoneyOf(money);
  if (money !== undefined && (!cash || cash.run !== run || cash.tick !== tick || cash.session !== session)) return undefined;
  return { run, session: session as number, tick: tick as number, minute, digest, present: Object.fromEntries(places.map(([place, ids]) => [place, ids!])), ...(cash && { money: cash }) };
}

/** The project's saved moments, newest first; what cannot be read is left out, never guessed. */
export function readMoments(projectId: string, store: Pick<Storage, "getItem"> = localStorage): BranchMoment[] {
  let raw: unknown;
  try { raw = JSON.parse(store.getItem(KEY + projectId) ?? "[]"); } catch { return []; }
  return Array.isArray(raw) ? raw.flatMap((each) => parseMoment(each) ?? []) : [];
}

/** Saves a moment for the project, replacing one of the same run and tick; keeps the newest few. */
export function saveMoment(projectId: string, moment: BranchMoment, store: Pick<Storage, "getItem" | "setItem"> = localStorage): BranchMoment[] {
  const kept = [moment, ...readMoments(projectId, store).filter((each) => each.run !== moment.run || each.tick !== moment.tick)].slice(0, KEEP);
  store.setItem(KEY + projectId, JSON.stringify(kept));
  return kept;
}

/** Removes one saved moment. */
export function dropMoment(projectId: string, moment: Pick<BranchMoment, "run" | "tick">, store: Pick<Storage, "getItem" | "setItem"> = localStorage): BranchMoment[] {
  const kept = readMoments(projectId, store).filter((each) => each.run !== moment.run || each.tick !== moment.tick);
  store.setItem(KEY + projectId, JSON.stringify(kept));
  return kept;
}

/** Why a saved moment cannot start a branch now, or undefined when it can. `run` is the run the project plays now. */
export function momentBlock(moment: BranchMoment, run: string | undefined, banking: boolean): string | undefined {
  if (run === undefined) return "Play the run once, so this moment's run can be checked.";
  if (moment.run !== run) return "Saved in an earlier run of this project. A reset started a new one, so this moment no longer belongs to it.";
  if (banking && !moment.money) return "Saved without the run's money, so the arms could not open on it.";
  return undefined;
}

export const momentsKey = (projectId: string): string => KEY + projectId;

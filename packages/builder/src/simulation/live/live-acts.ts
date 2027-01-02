// Moves asked of the running world from outside the organization (a mind run), as Simfile body acts: `affordance:go`
// to walk to a place, maybe `with` others who set out for it too, `affordance:board` to board a chosen line at a stop serving where the agent stands, and
// `affordance:leave` to get off at the stop its vehicle stands at.
export type BodyAct =
  | { actor: string; act_id: string; action?: "go"; to: string; with?: readonly string[]; replan?: true }
  | { actor: string; act_id: string; action: "board"; line: string; stop?: string }
  | { actor: string; act_id: string; action: "leave"; to?: string };

const isNames = (value: unknown): boolean => Array.isArray(value) && value.every((name) => typeof name === "string" && name !== "");

/** Whether a message from a mind run is a body act. */
export function isBodyAct(value: unknown): value is BodyAct {
  if (!value || typeof value !== "object") return false;
  const act = value as Record<string, unknown>;
  if (typeof act.actor !== "string" || typeof act.act_id !== "string") return false;
  if (act.action === "board") return typeof act.line === "string" && (act.stop === undefined || typeof act.stop === "string");
  if (act.action === "leave") return act.to === undefined || typeof act.to === "string";
  return (act.action === undefined || act.action === "go") && typeof act.to === "string"
    && (act.replan === undefined || act.replan === true) && (act.with === undefined || isNames(act.with));
}

const simfileAct = (act: BodyAct, together: boolean): { action: string; input: object } =>
  act.action === "board" ? { action: "affordance:board", input: { line: act.line, ...(act.stop && { stop: act.stop }) } }
    : act.action === "leave" ? { action: "affordance:leave", input: act.to ? { to: act.to } : {} }
      : { action: "affordance:go", input: { to: act.to, ...(act.replan && { replan: true }), ...(together && act.with?.length && { with: [...act.with] }) } };

/** Riders whose vehicle stands at a stop other than the one they boarded at, with that stop, as the frame shows them. */
export function stoppedRiders(frame: {
  agents: readonly { id: string; vehicleId?: string | undefined; board?: string | undefined }[];
  vehicles?: readonly { id: string; stop?: string | undefined }[] | undefined;
}): Map<string, string> {
  const stops = new Map((frame.vehicles ?? []).map((car) => [car.id, car.stop])), riders = new Map<string, string>();
  for (const { id, vehicleId, board } of frame.agents) {
    const stop = vehicleId && stops.get(vehicleId);
    if (stop && stop !== board) riders.set(id, stop);
  }
  return riders;
}

/** Refusals that mean "not this stop": the leave waits for the next one. */
const NOT_THIS_STOP = new Set(["not_stopped", "unknown_place", "no_way"]);

/**
 * Requests wait here and join the next step's acts, addressed to the tick about to be stepped. Simfile holds a
 * vehicle's doors only for the tick right after a frame showed it standing, and a mind answers later than that, so a
 * leave waits here until the rider's vehicle stands at a stop, goes out on that very next tick, and waits again for
 * the next stop while Simfile answers that this one does not lead where the rider asked. Each request holds the
 * doors, so the same stop is never asked twice: the vehicle would stand there for good.
 * `together`: whether the engine shares the pace of people who set out with each other. The city engine refuses such a
 * walk, so there each of them walks alone.
 */
export function createActQueue(together = true): {
  add(acts: readonly BodyAct[]): void;
  drain(tick: number, stopped: ReadonlyMap<string, string>): unknown[];
  settle(results: readonly unknown[]): void;
} {
  let pending: BodyAct[] = [];
  const sent = new Map<string, { act: BodyAct; stop?: string | undefined }>(), turnedDown = new Map<BodyAct, string>();
  return {
    add(acts) { pending.push(...acts); },
    drain(tick, stopped) {
      const due = pending.filter((act) => act.action !== "leave" || stopped.has(act.actor) && stopped.get(act.actor) !== turnedDown.get(act));
      pending = pending.filter((act) => !due.includes(act));
      return due.map((act) => {
        const act_id = sent.has(act.act_id) ? act.act_id + "-" + tick : act.act_id;
        if (act.action === "leave") sent.set(act_id, { act, stop: stopped.get(act.actor) });
        return { at_tick: tick, act_id, ...simfileAct(act, together), actor: act.actor, principal_id: "agent:" + act.actor };
      });
    },
    settle(results) {
      for (const result of results as { act_id?: string; accepted?: boolean; code?: string }[]) {
        const request = result.act_id === undefined ? undefined : sent.get(result.act_id);
        if (!request || result.accepted !== false || !NOT_THIS_STOP.has(result.code ?? "")) continue;
        if (request.stop && result.code !== "not_stopped") turnedDown.set(request.act, request.stop);
        pending.push(request.act);
      }
    },
  };
}

export interface TravelReceipt { actId: string; accepted: boolean; code?: string }
const travelCodes = new Set(["already_travelling", "unknown_place", "unknown_line", "no_route", "unreachable", "not_at_stop"]);

/** Pass only a decision's id, outcome and a known reason to the controller.
 * The public feed can contain unrelated events or multiple deliveries. */
export function travelReceipts(results: readonly unknown[]): TravelReceipt[] {
  const seen = new Map<string, TravelReceipt | null>();
  for (const result of results) {
    if (!result || typeof result !== "object" || !("act_id" in result) || typeof result.act_id !== "string"
      || !result.act_id.startsWith("mind-") || !("accepted" in result) || typeof result.accepted !== "boolean") continue;
    const actId = result.act_id, accepted = result.accepted;
    const code = !accepted && "code" in result && typeof result.code === "string" && travelCodes.has(result.code) ? result.code : undefined;
    const prior = seen.get(actId);
    if (prior === null || prior && (prior.accepted !== accepted || prior.code !== code)) seen.set(actId, null);
    else seen.set(actId, { actId, accepted, ...(code && { code }) });
  }
  return [...seen.values()].filter(r => r !== null);
}

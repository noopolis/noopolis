// Scheduled work is part of the playback record. Cameras only expand the saved decisions.
// A shift draw is constant for fifteen minutes, including when seeking across a boundary.
import { crowdMember, memberTask, SHIFT_MINUTES, shiftOutcome, type PopulationDay } from "@noopolis/model";
import type { SessionInput, SimEvent, SimSample } from "./live-types.ts";

// Work totals need the members present at the shift boundary, even during a jump.
export function shiftBoundary(input: SessionInput, tick: number): boolean {
  if (!input.settings.populationDay) return false;
  const dt = input.minutesPerTick ?? 1;
  const minute = input.settings.startMinute + input.settings.populationDay.offset + tick * dt;
  return Math.floor(minute / SHIFT_MINUTES) !== Math.floor((minute - dt) / SHIFT_MINUTES);
}

export function populationDay(input: SessionInput, sample: SimSample, events: SimEvent[]): void {
  const settings = input.settings.populationDay, day = sample.crowd?.detail;
  if (!settings || (!day && !sample.crowd)) return;
  const { seed, roles, purposes, uses, offset } = settings;
  const dt = input.minutesPerTick ?? 1;
  const tick = sample.tick + Math.round(offset / dt);
  const minute = input.settings.startMinute + offset + sample.tick * dt;
  if (day) day.clock = { seed, roles, ...(purposes ? { purposes } : {}), uses, minute };
  const slot = Math.floor(minute / SHIFT_MINUTES);
  if (day && shiftBoundary(input, sample.tick)) {
    for (const [place, value] of workBatches(day, slot)) {
      events.push({ kind: "population.work", payload: { place, tick, value } });
    }
  }
  // One event stores a deterministic decision stream for all the occupied places. The sample
  // carries the membership, clock and anchors. This keeps observation independent of camera edits.
  events.push({ kind: "population.decisions", payload: { tick, value: { version: 1, seed, minute, seconds: dt * 60 } } });
}

export function workBatches(day: PopulationDay, slot: number) {
  const result = new Map<string, { success: number; failure: number; sales: number }>();
  for (const [group, row] of Object.entries(day.stays)) {
    const work = day.bindings[group]?.["work"];
    // The compiler splits cyclists into a separate cohort. Their destination purpose stays the same.
    if (!work || crowdMember(day, group + ".0").purpose !== "work") continue;
    for (let i = 0; i < row.length; i++) {
      const code = row.charCodeAt(i);
      if (!code || code !== work.charCodeAt(i)) continue;
      const place = day.places[code - 1]!, use = day.clock?.uses[place];
      if (use === "portal" || use === "school" || use === "park") continue;
      let batch = result.get(place);
      if (!batch) result.set(place, batch = { success: 0, failure: 0, sales: 0 });
      const outcome = shiftOutcome(day.clock?.seed ?? "", group + "." + i, slot);
      if (outcome === "failure") batch.failure++;
      else batch.success++;
      if (outcome === "sale" && (use === "market" || use === "cafe")) batch.sales++;
    }
  }
  return result;
}

/** Expand one recorded actor's decisions without starting another run or a model. */
export function* recordedMemberDecisions(sample: Pick<SimSample, "tick" | "crowd">, actor: string, seconds: number): Generator<SimEvent> {
  const day = sample.crowd?.detail;
  if (!day?.clock) return;
  const [group, member] = actor.split(".");
  const place = day.places[(day.stays[group!]?.charCodeAt(Number(member)) ?? 0) - 1];
  if (!place) return;
  for (let elapsed = 0; elapsed < seconds; elapsed += 5) {
    const task = memberTask(day, actor, day.clock.minute + elapsed / 60);
    yield { kind: "population.action", actor, payload: { place, tick: sample.tick, value: { elapsed, ...task } } };
  }
}

// Expand the recorded decisions only when the console reads a tick. Named counters can
// be inspected in the scene. The remaining statistical workplaces keep their batch rows.
export function counterActions(sample: Pick<SimSample, "tick" | "crowd">, events: readonly unknown[]): SimEvent[] {
  const day = sample.crowd?.detail;
  if (!day?.clock) return [];
  const stream = events.find((e): e is SimEvent => !!e && typeof e === "object" && "kind" in e && e.kind === "population.decisions");
  const value = stream?.payload?.value;
  if (!value || typeof value !== "object" || !("version" in value) || value.version !== 1 || !("seconds" in value)
    || typeof value.seconds !== "number" || !Number.isFinite(value.seconds) || value.seconds <= 0) return [];
  const actions: SimEvent[] = [];
  for (const [place, use] of Object.entries(day.clock.uses)) {
    if (place.startsWith("map-") || (use !== "bank" && use !== "market")) continue;
    const code = day.places.indexOf(place) + 1;
    if (!code) continue;
    const key = String.fromCharCode(code);
    for (const [group, row] of Object.entries(day.stays)) {
      for (let i = row.indexOf(key); i >= 0; i = row.indexOf(key, i + 1)) {
        const actor = group + "." + i;
        for (const action of recordedMemberDecisions(sample, actor, value.seconds)) actions.push(action);
      }
    }
  }
  return actions;
}

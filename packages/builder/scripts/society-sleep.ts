// Borbely two-process circadian sleep physiology, ~90m ultradian NREM/REM cycles, multi-cause waking
// (cycle completion, alarm clock, bedroom/phone arousal, intense REM dreams), and personal habit cues.
// Physiology is stochastic biology (not conscious); habits are gentle felt cues that the LLM may follow or break.
import { hash, type AgentMindSpec, type Whereabouts } from "./society-bodies.ts";

export type Chronotype = "lark" | "neutral" | "owl" | "child" | "senior";
export type SleepStage = "awake" | "light" | "deep" | "rem";

export interface HabitProfile {
  chronotype: Chronotype;
  bedtimeMin: number;
  wakeStartMin: number;
  wakeEndMin: number;
  alarmMin?: number | undefined;
  targetCycles: number;
  beverage?: "mate" | "coffee" | "tea" | "milk" | undefined;
  morningHabit?: string | undefined;
  eveningHabit?: string | undefined;
}

export interface DeliveredDream {
  dream: string;
  interpretation: string;
  archetypes: string[];
  intensity: number;
  mood: string;
  remembered: boolean;
}

export interface SleepState {
  asleep: boolean;
  stage: SleepStage;
  sleepPressure: number;
  sleepStartMin: number;
  cyclesCompleted: number;
  lastDreamDay: number;
  groggyUntilMin: number;
  wokeReason?: string | undefined;
  wokeAnnounced: boolean;
  habitAnnouncedDay: number;
  pendingDream?: DeliveredDream | undefined;
  caffeineUntilMin: number;
}

export interface SleepOptions {
  agents: readonly AgentMindSpec[];
  seed: string;
  onSleepChange?: (agentId: string, asleep: boolean, reason: string) => void;
  onRemDream?: (agentId: string, day: number) => void;
  log?: (kind: string, fields: Record<string, unknown>) => void;
}

const CYCLE_MIN = 90;
const wrap = (m: number): number => ((m % 1440) + 1440) % 1440;
const distNight = (minOfDay: number, bedMin: number): number => (minOfDay - bedMin + 1440) % 1440;

/** Derives realistic chronotype, circadian window, optional alarm, and morning/evening habit cues from a profile. */
export function deriveHabitProfile(spec: AgentMindSpec, seed: string): HabitProfile {
  const h = hash(seed + "/sleep/" + spec.id);
  const text = [spec.role ?? "", spec.story ?? "", spec.brief ?? "", spec.soul ?? ""].join(" ").toLowerCase();
  const firstTrip = spec.day?.length ? Math.min(...spec.day.map((leg) => leg.at)) : undefined;
  const breakfast = spec.meals?.find((m) => m.kind === "breakfast")?.start;
  const beverage: HabitProfile["beverage"] = /\bmate\b|\byerba\b/.test(text) ? "mate"
    : /\bcoffee\b|\bespresso\b/.test(text) ? "coffee"
      : /\btea\b/.test(text) ? "tea"
        : (spec.age ?? 30) < 14 ? "milk" : (h % 3 === 0 ? "mate" : h % 3 === 1 ? "coffee" : "tea");
  const structured = h % 4 !== 0; // ~25% of adults have no rigid morning ritual

  if (spec.age !== undefined && spec.age < 14) {
    return {
      chronotype: "child", bedtimeMin: 21 * 60 + 30 + (h % 20), wakeStartMin: 7 * 60 + 10, wakeEndMin: 7 * 60 + 40,
      targetCycles: 6, beverage, morningHabit: structured ? "wash up and look for breakfast" : undefined,
      eveningHabit: "read or draw before bed",
    };
  }
  if (spec.age !== undefined && spec.age >= 65) {
    return {
      chronotype: "senior", bedtimeMin: 21 * 60 + 45 + (h % 25), wakeStartMin: 6 * 60 + 35, wakeEndMin: 7 * 60 + 15,
      targetCycles: 5, beverage, morningHabit: "put the kettle on for " + beverage + " by the window",
      eveningHabit: "wind down early with radio or a book",
    };
  }
  const owlRole = /\b(?:sound|musician|cook|bistro|chef|artist|bar|bartender|night|freelance|writer|dj)\b/.test(text);
  const larkRole = /\b(?:teacher|cashier|paramedic|nurse|doctor|bookkeeper|baker)\b/.test(text) || (firstTrip !== undefined && firstTrip < 8 * 60 + 15);
  const chronotype: Chronotype = owlRole && !larkRole ? "owl" : larkRole ? "lark" : h % 3 === 0 ? "owl" : h % 3 === 1 ? "lark" : "neutral";

  if (chronotype === "owl") {
    const bed = 23 * 60 + 45 + (h % 90); // 23:45 - 01:15
    const alarm = firstTrip !== undefined && firstTrip < 8 * 60 + 30 ? Math.max(6 * 60 + 15, firstTrip - 45) : undefined;
    return {
      chronotype, bedtimeMin: wrap(bed), wakeStartMin: Math.min(7 * 60 + 25 + h % 20, (breakfast ?? Infinity) - 25),
      wakeEndMin: Math.min(8 * 60 + 35, (breakfast ?? Infinity) - 5),
      ...(alarm !== undefined && { alarmMin: alarm }), targetCycles: 5, beverage,
      morningHabit: structured ? "put the kettle on for " + beverage + " once the fog clears" : undefined,
      eveningHabit: "stay up late unwinding",
    };
  }
  if (chronotype === "lark") {
    const alarm = firstTrip !== undefined && firstTrip < 8 * 60 + 30
      ? Math.max(6 * 60, firstTrip - 50)
      : breakfast !== undefined ? Math.max(6 * 60 + 30, breakfast - 45) : 7 * 60 + 10;
    return {
      chronotype, bedtimeMin: 22 * 60 + 30 + (h % 35), wakeStartMin: 6 * 60 + 40, wakeEndMin: 7 * 60 + 25,
      alarmMin: alarm, targetCycles: 5, beverage,
      morningHabit: structured ? "wash up and put the kettle on for " + beverage : undefined,
      eveningHabit: "read in bed before turning off the light",
    };
  }
  return {
    chronotype: "neutral", bedtimeMin: 23 * 60 + (h % 45), wakeStartMin: 7 * 60 + 5, wakeEndMin: 7 * 60 + 55,
    ...(breakfast !== undefined && { alarmMin: Math.max(6 * 60 + 45, breakfast - 40) }), targetCycles: 5, beverage,
    morningHabit: structured ? "make " + beverage + " in the kitchen" : undefined,
    eveningHabit: "check phone and turn in around 11",
  };
}

function stageInCycle(elapsedSleepMin: number): SleepStage {
  const pos = ((elapsedSleepMin % CYCLE_MIN) + CYCLE_MIN) % CYCLE_MIN;
  if (pos < 15) return "light";
  if (pos < 55) return "deep";
  if (pos < 70) return "light";
  return "rem";
}

/** Manages circadian sleep physiology, multi-cause waking, and dream/habit bodily perception for LLM agents. */
export function createSleepSystem(options: SleepOptions) {
  const { agents, seed } = options;
  const profiles = new Map<string, HabitProfile>();
  const homes = new Map<string, string>();
  const meals = new Map(agents.map(spec => [spec.id, spec.meals ?? []]));
  const states = new Map<string, SleepState>();
  let initialized = false;
  let lastTotalMin = -1;

  for (const spec of agents) {
    if (spec.body !== "llm") continue;
    profiles.set(spec.id, deriveHabitProfile(spec, seed));
    homes.set(spec.id, spec.home);
  }

  const initAt = (totalMin: number, whereOf: (id: string) => Whereabouts): void => {
    initialized = true;
    lastTotalMin = totalMin;
    const minOfDay = wrap(totalMin);
    for (const [id, prof] of profiles) {
      const here = whereOf(id);
      const atHome = !here.moving && Boolean(here.place && here.place === homes.get(id));
      const worldSleeping = here.sleeping === true;
      const sinceBed = distNight(minOfDay, prof.bedtimeMin);
      const typicalWake = prof.alarmMin ?? Math.round((prof.wakeStartMin + prof.wakeEndMin) / 2);
      const owlStillUp = prof.chronotype === "owl" && minOfDay >= 22 * 60 && sinceBed > 12 * 60;
      const asleep = atHome && !owlStillUp && (worldSleeping || (minOfDay >= 1 && minOfDay < 6 * 60 + 30 && sinceBed < distNight(typicalWake, prof.bedtimeMin)));
      const elapsed = asleep ? Math.max(30, sinceBed) : 0;
      const cycles = Math.floor(elapsed / CYCLE_MIN);
      states.set(id, {
        asleep,
        stage: asleep ? stageInCycle(elapsed) : "awake",
        sleepPressure: asleep ? Math.max(0.08, 0.9 - elapsed / (prof.targetCycles * CYCLE_MIN)) : Math.min(0.85, Math.max(0.08, (minOfDay - typicalWake + 1440) % 1440 / 1020)),
        sleepStartMin: asleep ? totalMin - elapsed : totalMin,
        cyclesCompleted: cycles,
        lastDreamDay: -1,
        groggyUntilMin: asleep ? -1 : totalMin + (minOfDay < typicalWake + 15 ? 10 : 0),
        wokeAnnounced: !asleep,
        habitAnnouncedDay: -1,
        caffeineUntilMin: -1,
      });
    }
  };

  const wakeUp = (id: string, st: SleepState, totalMin: number, reason: string): void => {
    if (!st.asleep) return;
    st.asleep = false;
    st.stage = "awake";
    st.groggyUntilMin = totalMin + (st.cyclesCompleted >= 4 ? 10 : 18);
    st.wokeReason = reason;
    st.wokeAnnounced = false;
    options.log?.("wake-up", { agent: id, reason, cycles: st.cyclesCompleted });
    options.onSleepChange?.(id, false, reason);
  };

  const fallAsleep = (id: string, st: SleepState, totalMin: number, reason: string): void => {
    if (st.asleep) return;
    st.asleep = true;
    st.stage = "light";
    st.sleepStartMin = totalMin;
    st.cyclesCompleted = 0;
    st.wokeReason = undefined;
    options.log?.("sleep", { agent: id, reason });
    options.onSleepChange?.(id, true, reason);
  };

  /** Advances physiological sleep pressure, ultradian REM cycles, alarms, and natural wakes. */
  const step = (totalMin: number, whereOf: (id: string) => Whereabouts): void => {
    if (!initialized) { initAt(totalMin, whereOf); return; }
    const dt = Math.max(0, totalMin - lastTotalMin);
    if (dt === 0) return;
    lastTotalMin = totalMin;
    const minOfDay = wrap(totalMin);
    const day = Math.floor(totalMin / 1440);

    for (const [id, st] of states) {
      const prof = profiles.get(id)!;
      if (st.asleep) {
        const elapsed = Math.max(0, totalMin - st.sleepStartMin);
        st.stage = stageInCycle(elapsed);
        st.cyclesCompleted = Math.floor(elapsed / CYCLE_MIN);
        st.sleepPressure = Math.max(0.05, st.sleepPressure - dt / (prof.targetCycles * CYCLE_MIN));

        // 1. REM Jungian dream trigger (once per night after >= 2 cycles while in REM).
        if (st.stage === "rem" && st.cyclesCompleted >= 2 && st.lastDreamDay < day) {
          st.lastDreamDay = day;
          options.onRemDream?.(id, day);
        }
        const meal = meals.get(id)?.find(m => minOfDay >= m.start && minOfDay < m.end && minOfDay - dt < m.start);
        if (meal && whereOf(id).place === homes.get(id)) {
          wakeUp(id, st, totalMin, "time for " + meal.kind);
          continue;
        }
        // 2. Alarm clock wake.
        if (prof.alarmMin !== undefined && minOfDay >= prof.alarmMin && minOfDay < prof.alarmMin + 3 && elapsed >= 60) {
          wakeUp(id, st, totalMin, "your alarm clock went off");
          continue;
        }
        // 3. Natural circadian / ultradian cycle-end wake (probabilistic once >= 2 cycles or near wake window).
        const cyclePos = elapsed % CYCLE_MIN;
        const nearCycleEnd = cyclePos >= 82 || cyclePos <= 6;
        const pastStart = minOfDay >= prof.wakeStartMin && minOfDay <= prof.wakeEndMin + 90;
        if (minOfDay >= prof.wakeEndMin && elapsed >= 180) {
          wakeUp(id, st, totalMin, "finished sleeping");
        } else if (pastStart && nearCycleEnd && st.cyclesCompleted >= 2) {
          const pWake = st.sleepPressure <= 0.2 ? 0.55 : st.cyclesCompleted >= prof.targetCycles ? 0.45 : 0.18;
          const roll = (hash(seed + "/wake-cycle/" + id + "/" + Math.floor(totalMin)) % 1000) / 1000;
          if (roll < pWake) wakeUp(id, st, totalMin, "woke naturally after a sleep cycle");
        }
      } else {
        const rate = totalMin < st.caffeineUntilMin ? 0.65 : 1;
        st.sleepPressure = Math.min(1, st.sleepPressure + (dt / 980) * rate);
        // Natural exhaustion sleep onset late at night when home and stationary.
        const here = whereOf(id);
        const lateNight = distNight(minOfDay, prof.bedtimeMin) < 5 * 60;
        if (!here.moving && here.place === homes.get(id) && lateNight && st.sleepPressure >= 0.88) {
          fallAsleep(id, st, totalMin, "drifted off to sleep");
        }
      }
    }
  };

  /** External physical/acoustic/phone stimulus that can wake a sleeping agent depending on sleep stage. */
  const arouse = (agentId: string, stimulus: string, strength: number, totalMin = lastTotalMin): boolean => {
    const st = states.get(agentId);
    if (!st || !st.asleep) return false;
    const threshold = st.stage === "deep" ? 0.72 : st.stage === "rem" ? 0.42 : 0.3;
    if (strength < threshold) return false;
    wakeUp(agentId, st, totalMin, stimulus);
    return true;
  };

  /** Delivers a generated nocturnal Jungian dream: probabilistically remembered or dropped; intense nightmares wake abruptly. */
  const deliverDream = (agentId: string, dream: Omit<DeliveredDream, "remembered">, totalMin = lastTotalMin): DeliveredDream => {
    const st = states.get(agentId);
    const intense = dream.intensity >= 0.8;
    const roll = (hash(seed + "/dream-keep/" + agentId + "/" + Math.floor(totalMin)) % 100) / 100;
    const remembered = intense || roll < 0.55;
    const delivered: DeliveredDream = { ...dream, remembered };
    if (st) {
      st.pendingDream = delivered;
      if (intense && st.asleep) wakeUp(agentId, st, totalMin, "woke abruptly from an intense dream");
    }
    return delivered;
  };

  const goToSleep = (agentId: string, nap = false): string => {
    const st = states.get(agentId);
    if (!st) return "You lie down to rest.";
    if (st.asleep) return "You are already asleep.";
    fallAsleep(agentId, st, Math.max(0, lastTotalMin), nap ? "lay down for a nap" : "went to bed");
    return nap ? "You lie down for a nap." : "You get into bed and fall asleep.";
  };

  const noteCaffeine = (agentId: string): void => {
    const st = states.get(agentId);
    if (st) st.caffeineUntilMin = Math.max(st.caffeineUntilMin, lastTotalMin + 150);
  };

  /** Felt bodily state, dream residue, and gentle procedural habit cues for the agent's wake prompt. */
  const describe = (agentId: string, totalMin = lastTotalMin, atHome = true): string => {
    const st = states.get(agentId), prof = profiles.get(agentId);
    if (!st || !prof || st.asleep) return "";
    const notes: string[] = [];
    if (!st.wokeAnnounced) {
      st.wokeAnnounced = true;
      notes.push("Just woke up (" + (st.wokeReason ?? "morning") + "; still groggy).");
      if (st.pendingDream) {
        notes.push(st.pendingDream.remembered
          ? "Still vivid from a dream last night: " + st.pendingDream.dream
          : "A dream just slipped away as you woke, leaving a faint " + st.pendingDream.mood + " feeling.");
        st.pendingDream = undefined;
      }
    } else if (totalMin < st.groggyUntilMin) {
      notes.push("Still a bit groggy from sleep.");
    }
    const day = Math.floor(totalMin / 1440);
    if (atHome && prof.morningHabit && st.habitAnnouncedDay < day && wrap(totalMin) < 11 * 60) {
      st.habitAnnouncedDay = day;
      notes.push("Usual morning habit: " + prof.morningHabit + " (follow or skip as you feel).");
    }
    if (st.sleepPressure >= 0.72) {
      notes.push("Feeling tired and heavy-eyed" + (prof.eveningHabit ? " (usual wind-down: " + prof.eveningHabit + ")" : "") + ".");
    }
    return notes.join(" ");
  };

  return {
    isAsleep: (id: string): boolean | undefined => states.get(id)?.asleep,
    restore: (id:string, value:SleepState, minute:number) => {
      if (!profiles.has(id)) return;
      states.set(id,{...value});
      initialized=true;
      lastTotalMin=minute;
    },
    stateOf: (id: string): SleepState | undefined => states.get(id),
    profileOf: (id: string): HabitProfile | undefined => profiles.get(id),
    step,
    arouse,
    deliverDream,
    goToSleep,
    noteCaffeine,
    describe,
  };
}

export type SleepSystem = ReturnType<typeof createSleepSystem>;

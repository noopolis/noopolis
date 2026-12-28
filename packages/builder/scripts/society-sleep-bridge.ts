// Coordinates circadian sleep physiology (`society-sleep.ts`), nocturnal Jungian archetype dreaming
// (`society-dreams.ts`), Mneme dream retention, external arousal, and 3D sleep-state sync for `society-mind.ts`.
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { extractDayResidue, generateJungianDream, type DreamAsk } from "./society-dreams.ts";
import { addMemory, listMemories } from "./society-memory.ts";
import type { SocietyModule } from "./society-payload.ts";
import { createSleepSystem } from "./society-sleep.ts";

export interface SleepBridgeWorld {
  record: readonly Record<string, unknown>[];
  of(id: string): { spot?: string | undefined };
  placeOf(id: string): { id: string; kind: string } | undefined;
  nameOf(id: string): string;
  log(kind: string, fields: Record<string, unknown>): void;
}

export interface SleepBridgeOptions {
  mind: SocietyModule;
  agents: readonly AgentMindSpec[];
  seed: string;
  view: WorldView;
  world: () => SleepBridgeWorld;
  askDream: (spec: AgentMindSpec) => DreamAsk | null;
  track: <T>(work: Promise<T>) => Promise<T>;
  onSleep: (agentId: string, asleep: boolean, homePlace: string | undefined) => void;
  onWake: (agentId: string, reason: string) => void;
  onFailed: (error: unknown) => void;
  dreamsEnabled?: (agentId: string) => boolean;
  dreamFraming?: (spec: AgentMindSpec) => string;
  onDreamDelivered?: (agentId: string, mood: string, intensity: number) => void;
}

/** Wires Borbely circadian sleep cycles, REM Jungian dreaming, and external waking into a live society run. */
export function createSleepBridge(options: SleepBridgeOptions) {
  const { mind, agents, seed, view } = options;
  const specOf = new Map(agents.map((agent) => [agent.id, agent]));
  const dreamCursor = new Map<string, number>();
  let synced = false;

  const totalMin = (): number => (view.day ?? 0) * 1440 + view.minute;

  const runRemDream = (agentId: string, day: number): void => {
    if (options.dreamsEnabled && !options.dreamsEnabled(agentId)) return;
    const spec = specOf.get(agentId);
    if (!spec) return;
    const ask = options.askDream(spec);
    if (!ask) return;
    const w = options.world();
    const since = dreamCursor.get(agentId) ?? 0;
    dreamCursor.set(agentId, w.record.length);
    const residue = extractDayResidue(w.record, agentId, (id) => w.nameOf(id), since);
    void options.track((async () => {
      const bank = await listMemories(mind, agentId).catch(() => []);
      const memLines = bank.slice(-6).map((entry) => entry.text);
      const raw = await generateJungianDream(spec, residue, memLines, ask, options.dreamFraming?.(spec));
      if (!raw) return;
      const delivered = sleep.deliverDream(agentId, raw, totalMin());
      options.onDreamDelivered?.(agentId, delivered.mood, delivered.intensity);
      w.log("dream", {
        agent: agentId, day, dream: delivered.dream, interpretation: delivered.interpretation,
        archetypes: delivered.archetypes, intensity: delivered.intensity, mood: delivered.mood, remembered: delivered.remembered,
      });
      if (delivered.remembered) {
        await addMemory(mind, agentId, "Dreamt on night " + day + " (" + delivered.mood + "): " + delivered.dream).catch(() => undefined);
      }
    })()).catch(options.onFailed);
  };

  const sleep = createSleepSystem({
    agents, seed,
    log: (kind, fields) => options.world().log(kind, fields),
    onSleepChange: (agentId, asleep, reason) => {
      const spec = specOf.get(agentId);
      const w = options.world();
      if (!asleep && w.placeOf(agentId)?.kind === "home" && !w.of(agentId).spot) w.of(agentId).spot = "bedroom";
      options.onSleep(agentId, asleep, spec?.home);
      if (!asleep) options.onWake(agentId, "woke up: " + reason);
    },
    onRemDream: runRemDream,
  });

  const step = (): void => {
    sleep.step(totalMin(), (id) => view.where(id));
    if (!synced) {
      synced = true;
      const w = options.world();
      for (const spec of agents) {
        if (spec.body !== "llm") continue;
        const asleep = sleep.isAsleep(spec.id);
        if (asleep === undefined) continue;
        if (!asleep && w.placeOf(spec.id)?.kind === "home" && !w.of(spec.id).spot) {
          const act = view.where(spec.id).activity;
          w.of(spec.id).spot = act === "bath" ? "bathroom" : act === "eat" || act === "cook" || act === "stove" || act === "fridge" || act === "sink" ? "kitchen" : act === "read" || act === "bedroom" ? "bedroom" : "living room";
        }
        options.onSleep(spec.id, asleep, spec.home);
      }
    }
  };

  return {
    step,
    isAsleep: (id: string): boolean | undefined => sleep.isAsleep(id),
    arouse: (agentId: string, stimulus: string, strength: number): boolean => sleep.arouse(agentId, stimulus, strength, totalMin()),
    phoneArouse: (from: string, to: string): void => {
      sleep.arouse(to, "your phone buzzed with a text from " + options.world().nameOf(from), 0.45, totalMin());
    },
    goToSleep: (agentId: string, nap: boolean): string => sleep.goToSleep(agentId, nap),
    noteCaffeine: (agentId: string): void => sleep.noteCaffeine(agentId),
    describe: (agentId: string): string => sleep.describe(agentId, totalMin()),
    sleep,
  };
}

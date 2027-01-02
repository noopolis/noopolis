// Coordinates circadian sleep physiology (`society-sleep.ts`), nocturnal Jungian archetype dreaming
// (`society-dreams.ts`), Mneme dream retention, external arousal, and 3D sleep-state sync for `society-mind.ts`.
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { extractDayResidue, generateJungianDream, type DreamAsk } from "./society-dreams.ts";
import { addMemory, listMemories } from "./society-memory.ts";
import type { SocietyModule } from "./society-payload.ts";
import { createSleepSystem } from "./society-sleep.ts";

export interface SleepBridgeWorld {
  record: readonly Record<string, unknown>[];
  roomOf?(id: string): string | undefined;
  inSight(id: string, other: string): boolean;
  of(id: string): { spot?: string | undefined; sitting: boolean };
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
  onSpot?: (agent: string, place: string, room: string, onBed?: boolean) => void;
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
    log: (kind, fields) => {
      const w = options.world();
      const open = (kind === "sleep" || kind === "wake-up") && typeof fields.agent === "string" && w.roomOf?.(fields.agent) === "open room";
      w.log(kind, open ? { ...fields, room: "open room", spot: "bedroom" } : fields);
    },
    onSleepChange: (agentId, asleep, reason) => {
      const spec = specOf.get(agentId);
      const w = options.world();
      const home = w.placeOf(agentId);
      if (!asleep && home?.kind === "home") {
        Object.assign(w.of(agentId), { spot: "bedroom", sitting: true });
        options.onSpot?.(agentId, home.id, "bedroom", true);
        // Waking is a visible change. Sounds have their own hearing and arousal paths.
        for (const peer of agents) {
          if (peer.id !== agentId && peer.body === "llm" && sleep.isAsleep(peer.id) === false && w.inSight(peer.id, agentId))
            options.onWake(peer.id, w.nameOf(agentId) + " just woke up");
        }
      }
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
        const home = w.placeOf(spec.id);
        if (!asleep && home?.kind === "home" && !w.of(spec.id).spot) {
          const spot = view.minute < 8 * 60 + 30 ? "bedroom" : "living room";
          w.of(spec.id).spot = spot;
          options.onSpot?.(spec.id, home.id, spot);
        } else if (!asleep && home?.kind === "home" && w.of(spec.id).spot === "bedroom") {
          options.onSpot?.(spec.id, home.id, "bedroom", w.of(spec.id).sitting);
        }
        const room = asleep ? "bedroom" : w.of(spec.id).spot ?? home?.id ?? "in transit";
        w.log(asleep ? "sleep" : "spot", { agent: spec.id, place: home?.id, room: w.roomOf?.(spec.id) ?? room, spot: room,
          ...(!asleep && room === "bedroom" && w.of(spec.id).sitting && { onBed: true }), ...(asleep && { reason: "asleep at start" }) });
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
    describe: (agentId: string): string => sleep.describe(agentId, totalMin(), options.world().placeOf(agentId)?.kind === "home"),
    sleep,
  };
}

// Coordinates cognition, bodily needs and pantry inventory for autonomous agents.
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { addProspectiveIntention, hybridCoalaRecall, listTypedMemories, upsertProceduralRule, upsertSemanticBelief, upsertTheoryOfMind } from "./society-coala-memory.ts";
import { assembleMindComponents, createPlanStore, type ActivePlan } from "./society-components.ts";
import { runSystem2Deliberation, shouldRunSystem2, type DeliberationAsk } from "./society-deliberation.ts";
import { canUnpack, unpacking, type CarriedGood } from "./society-home-rooms.ts";
import { createInteroceptionSystem } from "./society-interoception.ts";
import { resolveMindConfig, type MindConfigInput, type MindFeatures } from "./society-mind-config.ts";
import { createPantrySystem } from "./society-pantry.ts";
import { deriveCognitiveStyle, getPsychePlugin, type CognitiveStyle } from "./society-psyche.ts";
import type { SocietyModule } from "./society-payload.ts";
import { createSurpriseSystem, type SurpriseObservation } from "./society-surprise.ts";
export interface CognitionWorld {
  changes?: {history:boolean; exact?:boolean};
  pruneOffers?(): void;
  of(id: string): { spot?: string | undefined; items: (CarriedGood & { id?: string })[]; heard: { text: string; speaker?: string | null | undefined; read: boolean; band: string }[] };
  placeOf(id: string): { id: string; name: string; kind: string } | undefined;
  roomOf(id: string): string | undefined;
  sleeping(id: string): boolean;
  passingNear(id: string): readonly { id: string; where: string }[];
  nameOf(id: string): string;
  log(kind: string, fields: Record<string, unknown>): void;
}
export interface CognitionFeedEntry {
  kind: "s2" | "surprise" | "belief" | "plan" | "body" | "dream" | "task" | "choice";
  taskStatus?: "completed" | "interrupted";
  title: string;
  text: string;
  lens?: string;
  stance?: string;
  score?: number;
}
export interface CognitionBridgeOptions {
  onCognition?: (agentId: string, entry: CognitionFeedEntry) => void;
  mind: SocietyModule;
  agents: readonly AgentMindSpec[];
  homes: readonly string[];
  seed: string;
  view: WorldView;
  world: () => CognitionWorld;
  mindConfig?: MindConfigInput | undefined;
  askS2: (spec: AgentMindSpec) => DeliberationAsk | null;
  track: <T>(work: Promise<T>) => Promise<T>;
}

const CONFLICT_RE = /\b(?:secret|hide|hiding|lying|liar|borrowed|rent|seba|shut up|angry|furious|worried|scared|fever|cough|107|ambulance)\b/i;

// Shelf-label words too common to show that a person is after the item.
const GENERIC_GOODS = new Set(["fresh", "whole", "dried", "sweet", "generic", "house", "natural", "water"]);
const plainText = (text: string): string => text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const plainWords = (text: string): string[] => plainText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** The empty-shelf items this person's life, plan, memories or talk give them a reason to care about. */
function relevantGoods(labels: readonly string[], context: string): string[] {
  const text = plainText(context), known = new Set(plainWords(context));
  return labels.filter((label) => text.includes(plainText(label))
    || plainWords(label).some((word) => word.length >= 4 && !GENERIC_GOODS.has(word) && known.has(word)));
}

/** Modular mind + body coordinator honoring per-society/per-agent fidelity toggles (`lite` / `everyday` / `deep`). */
export function createCognitionBridge(options: CognitionBridgeOptions) {
  const { mind, agents, seed, view } = options;
  const features = new Map<string, MindFeatures>();
  const styles = new Map<string, CognitiveStyle>();
  for (const spec of agents) {
    features.set(spec.id, resolveMindConfig(options.mindConfig, Boolean(spec.parts?.length)));
    styles.set(spec.id, deriveCognitiveStyle(spec, seed));
  }
  const featuresOf = (id: string): MindFeatures => features.get(id) ?? resolveMindConfig(options.mindConfig, false);
  const styleOf = (id: string): CognitiveStyle => styles.get(id) ?? deriveCognitiveStyle({ id }, seed);
  const totalMin = (): number => (view.day ?? 0) * 1440 + view.minute;
  const nowSec = (): number => view.simTimeSec ?? totalMin() * 60;

  const interoAgents = agents.filter((a) => featuresOf(a.id).interoception);
  const intero = createInteroceptionSystem({
    agents: interoAgents, seed,
    log: (_kind, fields) => {
      const id = String(fields["id"]);
      options.world().log("interoception", { agent: id, ...fields });
      options.onCognition?.(id, { kind: "body", title: "Body", text: intero.describe(id) || "I feel comfortable again." });
    },
  });
  const pantry = createPantrySystem({
    homes: options.homes, seed, seconds:nowSec,
    log: (kind, fields) => options.world().log("pantry", { action: kind, ...fields }),
  });
  const surprise = createSurpriseSystem({
    seed,
    log: (_kind, fields) => {
      const id = String(fields["agentId"] ?? "");
      const w = options.world();
      w.log("surprise", { agent: id, place: w.placeOf(id)?.id, room: w.roomOf(id), score: fields["score"], category: fields["category"], reasons: fields["reasons"] });
    },
  });
  const plans = createPlanStore();
  const lastS2Sec = new Map<string, number>();
  const recentCoala = new Map<string, string[]>();
  const knownBeliefs = new Map<string, string>();
  const visitedDay = new Map<string, { day: number; places: Set<string> }>();
  const pendingShelves = new Map<string, { stocked: string[]; outOfStock: string[]; moved: string[] }>();
  const pendingBeliefs = new Map<string, { topic: string; belief: string }[]>();
  const pendingBlocked = new Map<string, string>();
  const pendingNightmare = new Set<string>();
  const pendingTexts = new Map<string, string[]>();
  const actions = new Map<string, string[]>(), dialog = new Map<string, string[]>();
  const remember = (id: string, text: string): void => {
    actions.set(id, [...(actions.get(id) ?? []), view.time + " " + text.slice(0, 140)].slice(-6));
  };
  const rememberDialog = (id: string, text: string): void => {
    dialog.set(id, [...(dialog.get(id) ?? []), view.time + " " + text.slice(0, 120)].slice(-5));
  };
  const recent = new Map<string, Map<string, number>>();
  const step = (): void => {
    const now = nowSec();
    for (const agent of agents) {
      if (agent.body !== "llm") continue;
      const peers = recent.get(agent.id) ?? new Map<string, number>();
      for (const [name, at] of peers) if (now < at || now - at > 90) peers.delete(name);
      for (const peer of options.world().passingNear(agent.id)) peers.set(options.world().nameOf(peer.id), now);
      recent.set(agent.id, peers);
    }
    if (!interoAgents.length) return;
    const w = options.world();
    intero.step(totalMin(), (id) => view.where(id), (id) => w.sleeping(id), !!w.changes?.history && options.mindConfig?.personal?.expression==="personal", !!w.changes?.exact);
  };

  const onDream = (agentId: string, mood: string, intensity: number): void => {
    options.onCognition?.(agentId, { kind: "dream", title: "Dream", text: mood, score: intensity });
    const cfg = featuresOf(agentId);
    if (cfg.interoception) intero.noteDreamMood(agentId, mood, intensity);
    if (cfg.surprise && intensity >= 0.8) pendingNightmare.add(agentId);
  };

  const onUse = (agentId: string, thing: string, action: string, taskId?: string, fraction = 1): void => {
    const cfg = featuresOf(agentId);
    const w = options.world();
    const place = w.placeOf(agentId);
    const homeId = place?.kind === "home" ? place.id : undefined;
    const text = (thing + " " + action).toLowerCase();
    if (cfg.interoception) {
      if (action === "eat") intero.noteEat(agentId, fraction * (/\bsnack\b/.test(text) ? 0.45 : 0.75));
      if (action === "drink" || action === "drink water") intero.noteDrink(agentId, /\b(?:mate|coffee|tea)\b/.test(text));
    }
    if (homeId && unpacking(action)) {
      const me = w.of(agentId);
      const goods = me.items.filter(g => canUnpack(g, agentId, action === "unpack all groceries"));
      if (goods.length) {
        const packed = goods.map(g => ({ label: g.label, count: g.count, ...(g.delivery && { forAgent: g.delivery.agent }) }));
        if (cfg.pantry) pantry.restock(homeId, goods, taskId ? { taskId, agent: agentId } : undefined);
        w.log("unpacked", { agent: agentId, place: homeId, goods: packed, ...(taskId && { taskId, tracksStock: cfg.pantry }) });
        me.items = me.items.filter(item => !goods.includes(item));
        w.pruneOffers?.();
      }
    }
  };

  const onArrive = (agentId: string, placeId: string, placeName: string): void => {
    const cfg = featuresOf(agentId);
    const spec = agents.find((a) => a.id === agentId);
    const day = view.day ?? 0;
    const cur = visitedDay.get(agentId);
    const set = cur && cur.day === day ? cur.places : new Set<string>();
    if (!spec || placeId !== spec.home) set.add(placeName);
    visitedDay.set(agentId, { day, places: set });
    if (cfg.concordiaComponents) {
      const hint = (spec && placeId === spec.home ? "head home " : "go to ") + placeId.replace(/[-_]+/g, " ") + " " + placeName;
      plans.advance(agentId, hint);
    }
  };

  const onShopSense = (agentId: string, placeName: string, sectionName: string, stocked: readonly string[], empty: readonly string[], moved: readonly { label: string; category: string; from: string }[]): void => {
    const cfg = featuresOf(agentId);
    if (cfg.surprise) {
      const prev = pendingShelves.get(agentId);
      const merge = (a: readonly string[] | undefined, b: readonly string[]) => [...new Set([...(a ?? []), ...b])];
      pendingShelves.set(agentId, {
        stocked: merge(prev?.stocked, stocked),
        outOfStock: merge(prev?.outOfStock, empty),
        moved: merge(prev?.moved, moved.map((m) => m.label + " (now in " + sectionName + ", moved from " + m.from + ")")),
      });
    }
    if (cfg.coalaMemory && moved.length) {
      const byCat = new Map<string, { labels: string[]; from: string }>();
      for (const item of moved) {
        const entry = byCat.get(item.category) ?? { labels: [], from: item.from };
        entry.labels.push(item.label);
        byCat.set(item.category, entry);
      }
      const queued = pendingBeliefs.get(agentId) ?? [];
      for (const [cat, entry] of byCat) {
        const topic = "shop-" + cat;
        const names = entry.labels.join(" and ");
        const verb = entry.labels.length > 1 ? " are now in " : " is now in ";
        const belief = "At " + placeName + ", " + names + verb + sectionName + " (moved from " + entry.from + ").";
        const key = agentId + "|" + topic;
        if (knownBeliefs.get(key) === belief) continue;
        knownBeliefs.set(key, belief);
        queued.push({ topic, belief });
      }
      if (queued.length) pendingBeliefs.set(agentId, queued);
    }
  };

  const onPhone = (toId: string, text: string): void => {
    if (!featuresOf(toId).surprise) return;
    pendingTexts.set(toId, [...(pendingTexts.get(toId) ?? []), text].slice(-4));
  };

  const onBlocked = (agentId: string, reason: string): void => {
    if (featuresOf(agentId).surprise) pendingBlocked.set(agentId, reason);
  };

  /** Runs surprise detection, CoALA typed recall, adaptive S1/S2 introspection, and Concordia component assembly. */
  const prepareWake = async (spec: AgentMindSpec, input: {
    sleepText: string; healthText: string; situation: string; presentNames: readonly string[]; heardLines: readonly string[];
    holding?: readonly string[]; shopNotes?: readonly string[];
  }): Promise<{ componentLines: string[]; coalaMemories: string[] }> => {
    const cfg = featuresOf(spec.id);
    const style = styleOf(spec.id);
    const w = options.world();
    const place = w.placeOf(spec.id);
    const room = w.roomOf(spec.id) ?? w.of(spec.id).spot;
    const nowM = totalMin();
    const sec = nowSec();
    const anyAdvanced = cfg.interoception || cfg.pantry || cfg.surprise || cfg.coalaMemory || cfg.concordiaComponents || cfg.deliberation !== "s1";
    if (!anyAdvanced) {
      return { componentLines: input.sleepText ? [input.sleepText] : [], coalaMemories: [] };
    }
    if (cfg.concordiaComponents) plans.seedFromSpec(spec, nowM);

    // 1. CoALA 4-way typed recall (prospective cues, Theory of Mind for present peers, semantic + decayed episodic).
    const prospectiveCues: string[] = [];
    const tomNotes: string[] = [];
    let coalaMemories: string[] = [];
    if (cfg.coalaMemory) {
      const typed = await options.track(listTypedMemories(mind, spec.id)).catch(() => []);
      const normPresent = new Set(input.presentNames.map((n) => n.toLowerCase().split(" ")[0] ?? n.toLowerCase()));
      for (const entry of typed) {
        const k = (entry.key ?? "").trim().toLowerCase();
        if (entry.kind === "prospective" && (k === view.time || normPresent.has(k))) prospectiveCues.push(entry.text);
        else if (entry.kind === "tom" && cfg.theoryOfMind && normPresent.has(k)) tomNotes.push((entry.key ?? "Someone") + ": " + entry.text);
      }
      const shopCue = place?.kind === "shop" ? [place.name, room ?? ""].join(" ") : "";
      const cue = [shopCue, input.healthText, ...input.heardLines.slice(-3), ...(pendingTexts.get(spec.id) ?? [])].filter(Boolean).join(" ");
      const usedSet = new Set(recentCoala.get(spec.id) ?? []);
      const dueSet = new Set([...prospectiveCues, ...tomNotes.map((n) => n.replace(/^[^:]+:\s*/, ""))].map((m) => m.toLowerCase()));
      const recalled = cue.trim()
        ? hybridCoalaRecall(typed, cue, { time: view.time, presentPeople: [...normPresent], limit: 3, recentlyUsed: usedSet, minScore: 0.42 })
        : hybridCoalaRecall(typed, "", { time: view.time, presentPeople: [...normPresent], limit: 2, recentlyUsed: usedSet, minScore: 0.42 });
      const dueHits = recalled.filter((m) => dueSet.has(m.toLowerCase()));
      const rankedHits = recalled.filter((m) => !dueSet.has(m.toLowerCase()) && !usedSet.has(m.toLowerCase())).slice(0, 2);
      coalaMemories = [...dueHits, ...rankedHits];
      if (rankedHits.length) {
        recentCoala.set(spec.id, [...(recentCoala.get(spec.id) ?? []), ...rankedHits.map((m) => m.toLowerCase())].slice(-12));
      }
    }

    // 2. Friston Active-Inference Surprise evaluation.
    const latestSpeech = input.heardLines.join(" ");
    const shelves = pendingShelves.get(spec.id); pendingShelves.delete(spec.id);
    const blockedAction = pendingBlocked.get(spec.id); pendingBlocked.delete(spec.id);
    const texts = pendingTexts.get(spec.id); pendingTexts.delete(spec.id);
    const nightmareWake = pendingNightmare.delete(spec.id);
    const bodyState = intero.stateOf(spec.id);
    const passing = w.passingNear(spec.id).map((p) => w.nameOf(p.id));
    let surp = { score: 0, reasons: [] as string[], category: "none" as string };
    if (cfg.surprise) {
      const plan = plans.get(spec.id);
      const context = [spec.brief, spec.duties, plan?.goal, ...(plan?.steps ?? []), ...input.heardLines, ...(texts ?? [])].filter(Boolean).join(" ");
      const obs: SurpriseObservation = {
        ...(place?.id && { place: place.id }), ...(room && { room }), peers: input.presentNames,
        recentCompanions: [...(recent.get(spec.id)?.keys() ?? [])],
        ...(passing.length && { passing }), ...(shelves && { shelves: shelves.stocked, outOfStock: relevantGoods(shelves.outOfStock, context) }),
        ...(shelves?.moved.length && { moved: shelves.moved }),
        ...(blockedAction && { blockedAction }), health: input.healthText,
        ...(bodyState && { stress: bodyState.stress }), ...(nightmareWake && { nightmareWake: true }),
        ...(latestSpeech && { speech: latestSpeech }), ...(texts?.length && { texts }),
        ...(prospectiveCues[0] && { overduePromise: prospectiveCues[0] }),
      };
      surp = surprise.evaluate(spec.id, obs);
      if (surp.score >= 0.35) options.onCognition?.(spec.id, {
        kind: "surprise", title: surp.category, text: surp.reasons.join(" · "), score: surp.score,
      });
      if (surp.score > 0 && cfg.interoception) intero.noteSurprise(spec.id, surp.score * style.stressSensitivity);
    }
    const logBelief = ({ topic, belief }: { topic: string; belief: string }): void => {
      w.log("belief_update", { agent: spec.id, topic, belief });
      options.onCognition?.(spec.id, { kind: "belief", title: topic, text: belief });
    };
    const deferredBeliefs = pendingBeliefs.get(spec.id);
    if (deferredBeliefs?.length) {
      pendingBeliefs.delete(spec.id);
      for (const { topic, belief } of deferredBeliefs) {
        void options.track(upsertSemanticBelief(mind, spec.id, topic, belief)).catch(() => undefined);
        logBelief({ topic, belief });
      }
    }
    const hasConflict = CONFLICT_RE.test(latestSpeech) || (texts?.some((t) => CONFLICT_RE.test(t)) ?? false);
    if (hasConflict && cfg.interoception) intero.noteSocialTone(spec.id, -0.22, 0.2 * style.stressSensitivity);

    // 3. Kahneman Dual-Process Gate (S1 vs private S2 introspection).
    let deliberationStance: string | undefined;
    const gate = shouldRunSystem2({
      mode: cfg.deliberation, surpriseScore: surp.score, stress: intero.stateOf(spec.id)?.stress ?? 0.1,
      highStakes: surp.reasons.some(reason => /^(Blocked|Tense speech|Message):/.test(reason)),
      hasConflict, hasDueProspective: prospectiveCues.length > 0, style, nowSec: sec,
      lastS2Sec: lastS2Sec.get(spec.id) ?? -9999, seed, agentId: spec.id,
    });
    if (gate.run) {
      const ask = options.askS2(spec);
      let ranS2 = false;
      if (ask) {
        try {
          const heldList = input.holding?.length
            ? input.holding.join(", ")
            : w.of(spec.id).items.map((i) => (i.count > 1 ? i.count + "x " : "") + i.label).join(", ");
          const shopNote = input.shopNotes?.length ? " Shop notice: " + input.shopNotes.join("; ") + "." : "";
          const visited = visitedDay.get(spec.id);
          const doneToday = visited && visited.day === (view.day ?? 0) && visited.places.size ? " Already visited today: " + [...visited.places].join(", ") + "." : "";
          const history = actions.get(spec.id)?.join(" | "), talk = dialog.get(spec.id)?.join(" | ");
          const fullSituation = "Time: " + view.time + ". " + input.situation + (heldList ? " Holding: " + heldList + "." : "") + shopNote + doneToday + (history ? " Your recent actions: " + history : "") + (talk ? " Recent conversation: " + talk : "");
          const out = await options.track(runSystem2Deliberation({
            spec, lens: cfg.psyche, style, situation: fullSituation, recentHeard: input.heardLines,
            memories: coalaMemories, surpriseReasons: surp.reasons,
            ...(plans.get(spec.id) && { activePlan: plans.get(spec.id) as ActivePlan }),
          }, ask));
          if (out) {
            ranS2 = true;
            lastS2Sec.set(spec.id, sec);
            deliberationStance = out.stance;
            w.log("deliberation", { agent: spec.id, place: place?.id, room, mode: "s2", lens: cfg.psyche, trigger: gate.trigger, surprise: Number(surp.score.toFixed(2)), thought: out.thought, ...(out.stance && { stance: out.stance }) });
            options.onCognition?.(spec.id, { kind: "s2", title: gate.trigger, text: out.thought, lens: cfg.psyche,
              score: surp.score, ...(out.stance && { stance: out.stance }) });
            if (out.planUpdate && cfg.concordiaComponents) {
              const goal = out.planUpdate.goal ?? plans.get(spec.id)?.goal ?? "get through the day";
              options.onCognition?.(spec.id, { kind: "plan", title: goal, text: out.planUpdate.steps.join(" → ") });
              plans.set(spec.id, goal, out.planUpdate.steps, nowM);
              w.log("plan_update", { agent: spec.id, goal, steps: out.planUpdate.steps });
            }
            if (out.beliefUpdate && cfg.coalaMemory) {
              const key = spec.id + "|" + out.beliefUpdate.topic.trim().toLowerCase();
              if (knownBeliefs.get(key) !== out.beliefUpdate.belief) {
                knownBeliefs.set(key, out.beliefUpdate.belief);
                await options.track(upsertSemanticBelief(mind, spec.id, out.beliefUpdate.topic, out.beliefUpdate.belief)).then(
                  () => logBelief(out.beliefUpdate!),
                  () => undefined,
                );
              }
            }
            if (out.prospective && cfg.coalaMemory) {
              await options.track(addProspectiveIntention(mind, spec.id, out.prospective.trigger, out.prospective.note)).catch(() => undefined);
            }
            if (out.tomUpdate && cfg.coalaMemory && cfg.theoryOfMind) {
              await options.track(upsertTheoryOfMind(mind, spec.id, out.tomUpdate.person, out.tomUpdate.belief)).catch(() => undefined);
            }
            if (out.proceduralUpdate && cfg.coalaMemory) {
              await options.track(upsertProceduralRule(mind, spec.id, out.proceduralUpdate.habit, out.proceduralUpdate.rule)).catch(() => undefined);
            }
          }
        } catch {
          // Graceful fallback to System 1 logged below.
        }
      }
      if (!ranS2) {
        w.log("deliberation", { agent: spec.id, place: place?.id, room, mode: "s1", lens: cfg.psyche, trigger: gate.trigger + ":fallback", surprise: Number(surp.score.toFixed(2)) });
      }
    } else if (cfg.deliberation !== "s1") {
      w.log("deliberation", { agent: spec.id, place: place?.id, room, mode: "s1", lens: cfg.psyche, trigger: gate.trigger, surprise: Number(surp.score.toFixed(2)) });
    }

    // 4. Concordia composable MindComponent assembly (strictly capped, zero bloat).
    const activePlan = plans.get(spec.id);
    const visitedNow = visitedDay.get(spec.id);
    const visitedToday = visitedNow && visitedNow.day === (view.day ?? 0) && visitedNow.places.size ? [...visitedNow.places] : undefined;
    const componentLines = assembleMindComponents({
      agentId: spec.id, nowMin: nowM,
      ...(place?.kind && { placeKind: place.kind }), ...(room && { room }),
      bodyText: cfg.interoception ? intero.describe(spec.id) : "",
      sleepText: input.sleepText,
      pantryText: cfg.pantry && place?.kind === "home" ? pantry.describe(place.id, room) : "",
      surpriseScore: surp.score, surpriseReasons: surp.reasons,
      ...(activePlan && { activePlan }), ...(visitedToday && { visitedToday }), prospectiveCues, tomNotes,
      ...(deliberationStance && { deliberationStance }),
      features: { interoception: cfg.interoception, pantry: cfg.pantry, surprise: cfg.surprise, concordiaComponents: cfg.concordiaComponents, theoryOfMind: cfg.theoryOfMind },
    });
    if (!cfg.interoception && input.sleepText && !componentLines.includes(input.sleepText)) componentLines.unshift(input.sleepText);
    return { componentLines, coalaMemories };
  };

  return {
    pantry, shelf: (id: string) => featuresOf(id).pantry ? pantry.shelf : undefined,
    featuresOf, budget:intero.snapshot, restoreBudget:intero.restore, needs: intero.stateOf, finishPantry: pantry.settle,
    reservePantry: (id: string, home: string, action: string, task: string, portions?: number) => featuresOf(id).pantry ? pantry.claim(home, action, task, portions) : undefined,
    systemHint: (spec: AgentMindSpec): string => getPsychePlugin(featuresOf(spec.id).psyche).systemHint(spec, styleOf(spec.id)),
    dreamFraming: (spec: AgentMindSpec): string => getPsychePlugin(featuresOf(spec.id).psyche).dreamFraming(spec),
    inspectPantry: (id: string, home: string) => featuresOf(id).pantry ? pantry.contents(home) : "",
    step, remember, rememberDialog, onDream, onUse, onArrive, onShopSense, onPhone, onBlocked, prepareWake,
  };
}

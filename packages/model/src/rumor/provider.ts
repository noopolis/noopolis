// The lockdown rumor as a Simfile dynamics provider (simfile.dynamics-provider.v1): Simfile owns the clock, the seed
// and the run ledger, the provider steps the building one 5 minute tick at a time. The batch bundles this file into a
// self-contained module beside each run's Simfile. The types below are the parts of Simfile's public provider contract
// this provider uses, written out so the model imports nothing outside itself. Event ends are Simfile object addresses:
// residents become `object:resident.<id>`, since an address part starts with a letter.
import { parseRumorConfig } from "./config.ts";
import { rumorInputs, RUMOR_WARNING, type RumorRecording } from "./decisions.ts";
import { sectionPositions, SECTION_BOUNDS } from "./section.ts";
import { RumorWorld, type RumorSnapshot } from "./world.ts";

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
interface EventDraft { cause_action_sequences: number[]; kind: string; payload: { [key: string]: Json }; source: string; target: string }
interface SpatialObject { id: string; position: [number, number]; velocity: [number, number] }

export interface RumorDynamicsProvider {
  api_version: "simfile.dynamics-provider.v1";
  id: string;
  integration: { [key: string]: Json };
  state_schema_version: string;
  version: string;
  initialize(context: { readonly config: unknown; readonly seed: string }): void;
  observe(): { channels: never[] };
  snapshot(): Json;
  restore(snapshot: Json): void;
  spatial(): { bounds: { min: [number, number]; max: [number, number] }; objects: SpatialObject[] };
  step(input: { readonly tick: number }): { action_results: never[]; events: EventDraft[]; tick: number };
}

/** The Simfile address of an event end, and back. */
export const rumorAddress = (id: string): string => /^[a-z]/u.test(id) ? `object:${id}` : `object:resident.${id}`;
export const rumorAddressId = (address: string): string => address.replace(/^object:(resident\.)?/u, "");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readSnapshot(value: unknown): { config: unknown; seed: string; state: RumorSnapshot } {
  if (!isRecord(value) || typeof value["seed"] !== "string" || !isRecord(value["state"])) throw new Error("Not a rumor snapshot.");
  const s = value["state"], minds = s["minds"];
  if (typeof s["tick"] !== "number" || typeof s["stock"] !== "number" || typeof s["posts"] !== "string"
    || typeof s["inbox"] !== "string" || !Array.isArray(minds)) throw new Error("Not a rumor snapshot.");
  const parsed = minds.map((m): [number, number, number, string] => {
    if (!Array.isArray(m) || m.length !== 4) throw new Error("Not a rumor snapshot.");
    const [a, b, c, d] = m;
    if (typeof a !== "number" || typeof b !== "number" || typeof c !== "number" || typeof d !== "string") throw new Error("Not a rumor snapshot.");
    return [a, b, c, d];
  });
  return { config: value["config"], seed: value["seed"], state: { tick: s["tick"], stock: s["stock"], minds: parsed, posts: s["posts"], inbox: s["inbox"] } };
}

/** A fresh provider; Simfile calls `initialize` before the first step. */
export function createDynamicsProvider(): RumorDynamicsProvider {
  return buildRumorProvider();
}

export function buildRumorProvider(tape?: RumorRecording): RumorDynamicsProvider {
  let world: RumorWorld | undefined;
  let inputs: ReturnType<typeof rumorInputs>;
  const initialize = ({ config, seed }: { config: unknown; seed: string }): RumorWorld => {
    const settings = parseRumorConfig(config);
    inputs = rumorInputs(settings, seed, tape);
    world = new RumorWorld(settings, seed);
    return world;
  };
  const current = (): RumorWorld => {
    if (!world) throw new Error("The rumor world is not initialized.");
    return world;
  };
  return {
    api_version: "simfile.dynamics-provider.v1",
    id: "noopolis-lockdown-rumor",
    integration: { model: tape ? RUMOR_WARNING : "Dose-threshold rumor contagion in a 2020 Buenos Aires lockdown building (modeled, not validated)" },
    state_schema_version: "noopolis.lockdown-rumor.v1",
    version: "1.0.0",
    initialize(context) {
      initialize(context);
    },
    observe: () => ({ channels: [] }),
    snapshot() {
      const w = current(), s = w.snapshot();
      return { config: JSON.parse(JSON.stringify(w.config)) as Json, seed: w.seed,
        state: { tick: s.tick, stock: s.stock, minds: s.minds, posts: s.posts, inbox: s.inbox } };
    },
    restore(snapshot) {
      const saved = readSnapshot(snapshot);
      initialize(saved).restore(saved.state);
    },
    spatial() {
      const w = current();
      return {
        bounds: { min: [...SECTION_BOUNDS.min], max: [...SECTION_BOUNDS.max] },
        objects: sectionPositions(w.building, w.schedule, w.now).map((position, i) => ({
          id: w.building.residents[i]?.id ?? String(i), position, velocity: [0, 0],
        })),
      };
    },
    step(input) {
      const w = current();
      if (input.tick !== w.now) throw new Error(`Rumor world is at tick ${w.now}, asked for ${input.tick}.`);
      const events = w.step(inputs.get(w.now)).map((e): EventDraft => ({ cause_action_sequences: [], kind: e.kind, payload: { ...e.payload }, source: rumorAddress(e.source), target: rumorAddress(e.target) }));
      return { action_results: [], events, tick: input.tick };
    },
  };
}

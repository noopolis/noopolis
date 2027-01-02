import type { Item } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { personalRuntime } from "./personal-runtime.ts";
import { mind } from "./society-autonomy-fixture.ts";
import type { RecordedRules } from "./society-rules.ts";
import type { SocietyOptions } from "./society-options.ts";
import { createTasks } from "./society-tasks.ts";
import { verbTools, type VerbOptions } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";

export const tool = (label: string): Item => ({ id: label, label, kind: "tool", count: 1 });

/** One small flat with real verbs, tasks and physical rules. Only Ana decides. Nobody else acts on their own. */
export function flat(ana: Partial<AgentMindSpec>, hooks: Partial<VerbOptions> = {}, personal=false, recordedRules?: RecordedRules) {
  const place = worldPlace({ id: "flat", kind: "home", name: "Flat" });
  const person = (id: string, more: Partial<AgentMindSpec> = {}): AgentMindSpec =>
    ({ id, name: id[0]!.toUpperCase() + id.slice(1), home: place.id, body: "llm", rules: "stochastic", voice: false, ...more });
  const agents = [person("ana", ana), person("ben")];
  const start = 32400;
  const office = worldPlace({ id: "office", kind: "work", name: "Office" });
  const view: WorldView = { places: [place, office], minute: start / 60, time: "09:00", tick: 0, simTimeSec: start, simSecondsPerTick: 1,
    where: () => ({ place: place.id, moving: false }) };
  const world = createWorld({ seed: "small", agents, places: [place, office], view, wake() {}, ...(recordedRules && { recordedRules }) });
  world.settle(new Map());
  for (const { id } of agents) world.of(id).spot = "kitchen";
  const tasks = createTasks(world);
  const verbs = (spec: AgentMindSpec) => verbTools({ mind, world, networks: [], transport: { send: async () => {}, roomMessages: async () => ({ messages: [] }) },
    phoneRoom: () => "", goPlace() {}, board() {}, leave() {}, acted() {}, said() {}, wake() {},
    interruptTask: tasks.interrupt, checkHomeAction: tasks.occupied, onHomeAction: (task: Parameters<NonNullable<VerbOptions["onHomeAction"]>>[0]) => { tasks.start({ ...task, startedSec: world.seconds() }); }, ...hooks } as VerbOptions, spec.id);
  const work: Promise<void>[] = [];
  const runtime = personalRuntime({ options: { seed: "small", agents: agents.slice(0, 1), models: {} } as unknown as SocietyOptions, settings: { mode: "plain", ...(personal && { expression:"personal" as const }) }, world, view,
    interrupt:tasks.interrupt, needs: () => undefined, model() {}, track: p => { work.push(p); }, verbs, wakeSnap: new Map(), decided: new Map(), acted() {} });
  async function pass(seconds: number) {
    for (let i = 0; i < seconds; i++) {
      view.tick = (view.tick ?? 0) + 1;
      view.simTimeSec = start + view.tick;
      view.minute = Math.floor(view.simTimeSec / 60);
      world.clock(view.tick);
      tasks.advance(world.seconds());
      runtime.step(view.tick);
      await Promise.all(work.splice(0));
      await runtime.idle(false);
    }
  }
  const did = (verb = "") => world.record.filter(e => e.kind === "verb" && e.agent === "ana" && String(e.verb).startsWith(verb));
  const refused = () => did().filter(e => !e.ok).map(e => ({ at: e.tick, act: JSON.stringify([e.verb, e.params]), why: String(e.result) }));
  const act = async (id: string, verb: string, params: object) => {
    const agent = agents.find(a => a.id === id);
    await verbs(agent!).find(t => t.name === verb)!.execute("c", params);
  };
  return { world, view, tasks, pass, did, refused, act, agents, runtime };
}

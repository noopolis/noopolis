import type { Society } from "./schema.ts";
import type { SimGenerator, SimWorld } from "./simfile.ts";
import { tickSeconds } from "./sim-time.ts";
import { dynamicsIssues, intervalOf, secondsOf, supply, type SceneCondition, type SceneSource } from "./scene-dynamics.ts";

export const sceneCount = (id: string): string => "scene_count_" + id;
export const sceneDeparted = (id: string): string => "scene_out_" + id;
const pad = (n: number): string => String(n).padStart(6, "0");
const equal = (variable: string, value: number): string => "(1 - step(1, abs(" + variable + " - " + value + ")))";

function condition(when: SceneCondition) {
  const entry = Object.entries(when)[0];
  if (!entry) throw Error("A condition needs a counter.");
  const [id, test] = entry;
  return { variable: sceneCount(id), ...(typeof test === "number" ? { above: test - 1, below: test + 1 } : test) };
}

function rateCurve(source: SceneSource, local: string, weekday: string): string {
  let prev = 0;
  const terms: string[] = [];
  for (const [at, rate] of Object.entries(source.perHour ?? {}).sort(([a], [b]) => a < b ? -1 : 1)) {
    terms.push("(" + (rate - prev) + ") * step(" + secondsOf(at) + ", " + local + ")");
    prev = rate;
  }
  const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const factors = Object.entries(source.days ?? {}).map(([day, value]) => "(" + (value - 1) + ") * " + equal(weekday, days.indexOf(day)));
  return "(" + terms.join(" + ") + ")" + (factors.length ? " * (1 + " + factors.join(" + ") + ")" : "");
}

/** Install only native trace declarations. Simfile evaluates all times, draws, transfers and observations. */
export function installSceneDynamics(project: Society, world: SimWorld): SimWorld {
  const d = project.dynamics;
  if (!d) return world;
  if (!["0.2", "0.3"].includes(String(world.simfile_version)) || world.dynamics || world.external_inputs)
    throw Error("Use a Simfile 0.2 or 0.3 trace without a dynamics module or existing external inputs.");
  const session = project.liveSession ?? {}, ticks = session.ticks ?? 0;
  const start = session.startMinute ?? world.variables?.local_minute?.initial ?? 420;
  const seconds = session.simSecondsPerTick ?? tickSeconds(world.clock);
  const errors = dynamicsIssues(d, { ...session, startMinute: start, simSecondsPerTick: seconds },
    [...project.teams, ...project.outdoorPlaces ?? []].map(p => p.id), [project.id, ...project.teams.map(t => t.id), ...project.people.map(p => p.id)]);
  if (errors.length) throw Error(errors.map(e => e.path + " " + e.message).join("\n"));
  world.simfile_version = "0.3";
  world.clock = { ...world.clock, seed: project.id, sim_per_tick: seconds + "s" };
  const variables = world.variables ??= {}, generators = world.generators ??= {}, rules = world.rules ??= {};
  const probes = world.probes ??= {};
  for (const section of [variables, generators, rules, probes]) {
    const collision = Object.keys(section).find(key => key.startsWith("scene_"));
    if (collision) throw Error("Reserved scene id " + collision + " in Simfile.");
  }
  const inputs: Record<string, { quota: string; to: string; accepted: string; rows: number }> = {};
  world.external_inputs = inputs;
  const declare = (name: string, upper: number, initial = 0): string => {
    if (!Number.isSafeInteger(upper) || upper < initial) throw Error("Unsafe upper bound for " + name);
    variables[name] = { scope: "global", range: "0.." + Math.max(1, upper), initial };
    return name;
  };
  let order = 0;
  const generate = (generator: SimGenerator): void => { generators["scene_g_" + pad(order++)] = generator; };
  const set = (variable: string, eq: string): void => generate({ kind: "deterministic", variable, set_eq: eq });
  const delta = (variable: string, eq: string): void => generate({ kind: "deterministic", variable, delta_eq: eq });
  const sources = Object.keys(d.sources).sort();
  const total = Object.values(d.sources).reduce((n, s) => n + supply(s, ticks, seconds).total, 0);
  // One transfer per visitor per tick, plus at most one increment per crossing rule per tick.
  const bound = total * (ticks + 1) + ticks * d.rules.length;
  for (const [id, initial] of Object.entries(d.stocks)) declare(sceneCount(id), initial + bound, initial);
  const local = declare("scene_seconds", 86400);
  set(local, "mod(t + " + start * 60 + ", 86400)");
  const weekday = "mod(" + (session.date ? new Date(session.date).getUTCDay() : 0) + " + floor((t + " + start * 60 + ") / 86400), 7)";
  const gate = (id: string): string => "scene_open_" + id;
  for (const [id, queue] of Object.entries(d.queues)) {
    declare(sceneCount(id), total);
    declare(sceneDeparted(id), bound);
    declare(gate(id), 1);
    const hours = queue.open;
    if (hours) {
      const [a, b] = hours.map(secondsOf);
      set(gate(id), (hours[0] > hours[1] ? "1 + " : "") + "step(" + a + ", " + local + ") - step(" + b + ", " + local + ")");
    } else set(gate(id), "1");
  }
  // Draw ids stay stable when another source is added. Only the admission gates depend on source order.
  for (const [id, source] of Object.entries(d.sources)) {
    if (typeof source.batch !== "object") continue;
    const [lo, hi] = source.batch.uniform;
    const draw = declare("scene_draw_" + id, hi + 1);
    generators["scene_a_" + id] = { kind: "deterministic", variable: draw, set_eq: "0" };
    generators["scene_b_" + id] = { kind: "stochastic", variable: draw, uniform: [lo, hi + 1] };
  }
  for (const id of sources) {
    const s = d.sources[id];
    if (!s) continue;
    const { peak, total: rows } = supply(s, ticks, seconds);
    const quota = declare("scene_quota_" + id, peak);
    const accepted = declare(sceneCount(id), rows);
    inputs[id] = { quota, accepted, rows, to: sceneCount(s.people ?? s.items ?? "") };
    if (s.perHour) {
      const credit = declare("scene_credit_" + id, (peak + 1) * 3600);
      delta(credit, seconds + " * " + rateCurve(s, local, weekday));
      set(quota, "floor(" + credit + " / 3600)");
      set(credit, "mod(" + credit + ", 3600)");
    } else {
      const batch = typeof s.batch === "object" ? "min(" + s.batch.uniform[1] + ", floor(scene_draw_" + id + "))" : String(s.batch ?? 1);
      const firing = s.every ? equal("mod(t, " + intervalOf(s.every) + ")", 0) : s.at?.map(t => equal(local, secondsOf(t))).join(" + ");
      set(quota, batch + " * (" + firing + ")");
    }
  }
  for (const [id, queue] of Object.entries(d.queues)) {
    if (!queue.open) continue;
    delta(sceneDeparted(id), sceneCount(id) + " * (1 - " + gate(id) + ")");
    set(sceneCount(id), sceneCount(id) + " * " + gate(id));
  }
  const staged: Array<() => void> = [];
  d.rules.forEach(({ when, then: a }, i) => {
    if (when !== "tick") {
      rules["scene_rule_" + pad(i)] = { when: condition(when), fire: "per_crossing",
        do: [{ action: "variable:delta", variable: sceneCount(String(a.add)), value: 1 }] };
      return;
    }
    const from = String(a.from), to = String(a.to);
    const moved = declare("scene_move_" + pad(i), total);
    const limits = [sceneCount(from)];
    if (a.max !== undefined) limits.push(String(a.max));
    if (a.take) limits.push(sceneCount(a.take));
    const reserve = limits.length === 1 ? sceneCount(from) : "min(" + limits.join(", ") + ")";
    set(moved, reserve + (to === "exit" ? "" : " * " + gate(to)));
    delta(sceneCount(from), "-" + moved);
    delta(sceneDeparted(from), moved);
    if (a.take) delta(sceneCount(a.take), "-" + moved);
    if (a.give) delta(sceneCount(a.give), moved);
    if (to !== "exit") staged.push(() => delta(sceneCount(to), moved));
  });
  for (const move of staged) move();
  for (const [id, p] of Object.entries(d.probes))
    probes["scene_" + id] = { when: condition(p.when), expect: p.atEnd ? { at_end: true } : { at_least: p.atLeast } };
  return world;
}

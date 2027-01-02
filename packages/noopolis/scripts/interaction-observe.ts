// This is a new simulation, unlike the offline replay. Never write menus
// into the recording or start a provider through this command.
import { parseArgs } from "node:util";
import { parseRunArgs } from "../bin/noopolis.ts";
import { digestOf } from "./decision-rating.ts";
import { localDecisions } from "./decision-trial.ts";
import { observeChoices } from "./observed-choices.ts";
import { replaySource } from "./replay-check.ts";
import { replayFlags, runner, textFlag } from "./replay-session.ts";

async function observe() {
  const { positionals: [target, ...extra], values } = parseArgs({ allowPositionals: true, options: {
    ...replayFlags, "local-port": textFlag, digest: textFlag, model: textFlag, seed: textFlag, out: textFlag,
    "sim-seconds-per-tick": textFlag, "action-temperature": textFlag, choices: { type: "boolean" }, "serial-seeded": { type: "boolean" },
  } });
  const { "engine-root": engine, "local-port": port, digest, choices, "serial-seeded": serial, ...settings } = values;
  const { model, out, seed, ticks } = settings;
  if (!target || extra.length || !port || !/^\d+$/u.test(port) || !digest || !model || !out || !seed || !ticks)
    throw Error("Usage: pnpm eval:observe PROJECT --out NEW_RUN --seed SEED --ticks N --local-port PORT --model NAME --digest SHA256 [--choices] [--serial-seeded] [--engine-root CHECKOUT] [mind and clock options]");
  const local = localDecisions(Number(port), model, digest);
  const args = parseRunArgs([target, "--structured-actions", "--endpoint", "http://127.0.0.1:" + Number(port) + "/v1",
    ...Object.entries(settings).flatMap(([k, v]) => ["--" + k, v])]);
  if (args.model.kind !== "endpoint") throw Error("Expected an endpoint.");
  const requestPolicy = serial ? "serial-seeded-v1" as const : undefined;
  const options = { ...args, ...(requestPolicy && { requestPolicy }), model: { ...args.model, apiKey: "" }, caller: "noopolis-eval" };
  const run = await runner(engine, requestPolicy);
  const original = globalThis.fetch, api = observeChoices(Number(port), model, original, serial ? seed : undefined);
  await local.verify();
  const execute = async () => {
    try {
      globalThis.fetch = api.send;
      return await run(options);
    } finally { globalThis.fetch = original; }
  };
  const { outDir, usage } = await execute();
  await local.verify();
  const source = await replaySource(outDir);
  if (source.requestPolicy !== requestPolicy || source.seed !== seed || source.model !== model || source.ticks !== args.ticks) throw Error("Run does not match the observation.");
  const result = api.report(source.worldEvents, seed, source.step, source.ticks, Boolean(choices));
  // Early structured runners counted purposes before adding per-response detail.
  if (result.requests !== (usage.byPurpose.body ?? 0) || (usage.bodyResponses && result.requests !== usage.bodyResponses.total)
    || result.other + result.requests !== usage.calls)
    throw Error("Successful local responses do not match usage. Check the sealed recording separately.");
  return { model, digest, events: source.worldEvents.length, frames: source.ticks,
    scenario: digestOf(source.key), world: digestOf(JSON.stringify(source.worldEvents)), usage, ...result };
}

try {
  process.stdout.write(JSON.stringify(await observe()) + "\n");
} catch (err) {
  process.stderr.write((err instanceof Error ? err.message : "Cannot observe this local run.") + "\n");
  process.exitCode = 1;
}

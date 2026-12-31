import { parseArgs } from "node:util";
import { decisionOffers, transferCoverage, visibleChoices } from "./decision-offers.ts";
import { pickupOffers } from "./pickup-offers.ts";
import { decisionSample } from "./decision-sample.ts";
import { reconstruct, replayFlags, textFlag } from "./replay-session.ts";

async function replay() {
  const { positionals: [run, target, ...extra], values } = parseArgs({ allowPositionals: true, options: {
    ...replayFlags, pickups: { type: "boolean" }, choices: { type: "boolean" }, offers: { type: "boolean" }, destination: textFlag, sample: { type: "boolean" },
  } });
  if (!run || !target || extra.length) throw Error("Usage: pnpm eval:replay RUN PROJECT [--ticks N] [--sample] [--choices] [--pickups] [--offers [--destination ROOM]] [--engine-root CHECKOUT] [original mind and clock options]");
  const { "engine-root": engine, choices: includeChoices, pickups, offers, destination, sample, ...settings } = values;
  if (destination !== undefined && (!offers || !destination.trim())) throw Error("Use --destination ROOM with --offers.");
  const { source, evidence, choices, candidates } = await reconstruct(run, target, engine, settings);
  return { ...evidence,
    ...(includeChoices && { transfers: transferCoverage(choices), choices: choices.map(c => ({ command: c.index + 1, listed: visibleChoices(c.menu) })) }),
    ...(pickups && { pickups: pickupOffers(source.worldEvents, source.step, source.ticks, choices) }),
    ...(offers && { offers: decisionOffers(source.worldEvents, source.step, source.ticks, choices, destination) }),
    ...(sample && { selection: decisionSample(source.worldEvents, source.step, source.ticks, candidates) }) };
}

try {
  process.stdout.write(JSON.stringify(await replay()) + "\n");
} catch (err) {
  process.stderr.write((err instanceof Error ? err.message : "Cannot replay this capture.") + "\n");
  process.exitCode = 1;
}

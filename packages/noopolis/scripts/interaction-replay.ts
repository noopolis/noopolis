import { parseArgs } from "node:util";
import { decisionOffers } from "./decision-offers.ts";
import { decisionSample } from "./decision-sample.ts";
import { reconstruct, replayFlags, textFlag } from "./replay-session.ts";

async function replay() {
  const { positionals: [run, target, ...extra], values } = parseArgs({ allowPositionals: true, options: {
    ...replayFlags, offers: { type: "boolean" }, destination: textFlag, sample: { type: "boolean" },
  } });
  if (!run || !target || extra.length) throw Error("Usage: pnpm eval:replay RUN PROJECT [--ticks N] [--sample] [--offers [--destination ROOM]] [--engine-root CHECKOUT] [original mind and clock options]");
  const { "engine-root": engine, offers, destination, sample, ...settings } = values;
  if (destination !== undefined && (!offers || !destination.trim())) throw Error("Use --destination ROOM with --offers.");
  const { source, evidence, choices, candidates } = await reconstruct(run, target, engine, settings);
  return { ...evidence,
    ...(offers && { offers: decisionOffers(source.worldEvents, source.step, source.ticks, choices, destination) }),
    ...(sample && { selection: decisionSample(source.worldEvents, source.step, source.ticks, candidates) }) };
}

try {
  process.stdout.write(JSON.stringify(await replay()) + "\n");
} catch (err) {
  process.stderr.write((err instanceof Error ? err.message : "Cannot replay this capture.") + "\n");
  process.exitCode = 1;
}

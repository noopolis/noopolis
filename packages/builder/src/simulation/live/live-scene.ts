import { sceneCount, sceneDeparted, sha256Hex, type SceneObservation } from "@noopolis/model";
import type { RunFileText, LiveStep, RecordFile, SessionInput, SimfileEngine } from "./live-types.ts";
import { recordedTick } from "./live-recorded-tick.ts";
import { runRecordBundle, sendZip } from "./live-record.ts";

const json = (value: unknown): string => JSON.stringify(value, null, 2) + "\n";
const file = (path: string, text: string): RecordFile => ({ path, chunks: [text] });

/** The state, input tape and run receipt all come from the same steps the user saw. */
export function sceneCapture(input: SessionInput, engine: SimfileEngine | undefined, record: () => RecordFile[]) {
  const design = input.settings.sceneDesign;
  if (!design) return;
  const lines: string[] = [], tape: unknown[] = [], acts: unknown[] = [];
  let previous: SceneObservation | undefined, files: RecordFile[] | undefined;
  const counters = input.publicVariables.filter(k => k.startsWith("scene_count_")).map(k => k.slice("scene_count_".length));
  const queues = counters.filter(k => input.publicVariables.includes(sceneDeparted(k)));
  return {
    add(step: LiveStep): void {
      const vars = step.sample.variables;
      const counts = Object.fromEntries(counters.map(id => [id, vars[sceneCount(id)] ?? 0]));
      const observation: SceneObservation = { minute: (vars.scene_seconds ?? 0) / 60, counts, queues: queues.map(id => ({
        id, seed: input.seed ?? "", waiting: counts[id] ?? 0, departed: vars[sceneDeparted(id)] ?? 0,
        before: previous?.counts[id] ?? 0, left: previous?.queues.find(q => q.id === id)?.departed ?? 0,
      })) };
      previous = observation;
      step.frame.scene = observation;
      for (const event of step.events) if (event.kind === "world.input") tape.push(event.payload);
      acts.push(...step.actions);
      lines.push(recordedTick(step));
      if (!step.done) return;
      const run = record();
      const report = run.find(f => f.path === "report.json");
      if (!report) throw Error("The scene run has no Simfile report.");
      const { probes } = JSON.parse(report.chunks.join("")) as Required<Pick<SceneObservation, "probes">>;
      observation.probes = probes.filter(p => p.probeId.startsWith("scene_")).map(p =>
        p.passed || p.evidence.length ? p : { ...p, evidence: ["sample:" + step.sample.tick] });
      files = [
        ...runRecordBundle(input, run.map(f => ({ path: f.path, parts: f.chunks })), [json(acts)]).map(f => ({ path: f.path, chunks: f.parts })),
        file("world-input/inputs.json", json(tape)), file("noopolis.json", design),
        { path: "noopolis/session.jsonl", chunks: lines },
      ];
      const hashes = Object.fromEntries(files.map(f => [f.path, sha256Hex(f.chunks.join(""))]));
      files.push(file("receipt.json", json({ format: "noopolis.scene-run.v1", engine, seed: input.seed,
        ticks: input.settings.ticks, startMinute: input.settings.startMinute, minutesPerTick: input.minutesPerTick,
        probes: observation.probes, hashes })));
    },
    files(): RecordFile[] {
      if (!files) throw Error("Finish the scene before downloading its run.");
      return files;
    },
  };
}

/** Return the active worker's sealed observations without rerunning the clock. */
export async function sendScene(port: MessagePort, files: (() => RecordFile[]) | undefined, extra: RunFileText[]): Promise<void> {
  try {
    if (!files) throw Error("No active scene.");
    await sendZip(files().map(f => ({ path: f.path, parts: f.chunks })), extra, (message, transfer) => port.postMessage(message, transfer ?? []));
  } catch (error) {
    port.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  } finally { port.close(); }
}

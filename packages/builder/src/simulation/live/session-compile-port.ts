import type { Society } from "@noopolis/model";
import { chooseCityData, loadStreetData, provideStreetData, streetLayoutParts } from "../../worlds/contract/index.ts";
import type { CrowdStart } from "./crowd-start.ts";
import type { CompileCache, CompilePort, PreparedInput } from "./session-compile.ts";
import { crowdCompilesLater } from "./session-project.ts";

/** Answers compile and layout requests on `port` (the worker's global scope, or a MessagePort in tests), from `cache` when
 *  it holds the design. */
export function attachCompileWorker(
  port: CompilePort, cache?: CompileCache, loadPreparation = () => import("./session-compile.ts"),
): void {
  // The layouts being worked out. A compile lays the world out too, but the page draws the world from the layout and
  // only plays it from the session: once the map is in, a compile lets the layouts asked for meanwhile go out first,
  // even when it was asked first. (A compile that ran first would lay the world out itself, in the same task, and
  // the layout's parts would wait for the whole compile.)
  let laying: Promise<unknown> = Promise.resolve();
  // The page can use a compiled input immediately. Release the worker only after its cache writes and layouts finish.
  let active = 0;
  const finished = (): void => { if (--active === 0) port.postMessage({ type: "idle" }); };
  const clocks = new Map<number, (start?: CrowdStart) => void>();
  const compile = (id: number, project: Society, crowd = true, start?: CrowdStart, legacyOpening = false, openingDetails = false): Promise<PreparedInput> => loadStreetData(project, false, openingDetails ? "layout" : undefined).catch(() => {})
    .then(() => new Promise((next) => setTimeout(next))).then(() => laying).then(async () => {
      const { prepareLoadedSession } = await loadPreparation();
      return prepareLoadedSession(project, crowd, start, () => new Promise((told) => {
        clocks.set(id, told);
        port.postMessage({ type: "clock", id });
      }), legacyOpening);
    });
  port.onmessage = ({ data }) => {
    if (data.type === "city-map") {
      provideStreetData(data);
      return;
    }
    if (data.type === "clock") {
      clocks.get(data.id)?.(data.start);
      clocks.delete(data.id);
      return;
    }
    active++;
    chooseCityData(data.detailed ?? false);
    if (data.type === "lay-out") {
      const { id, project, oldStops } = data;
      const laid = loadStreetData(project, false, data.openingDetails ? "layout" : undefined).then(() => { for (const part of streetLayoutParts(project, !!oldStops)) port.postMessage({ type: "laid-out", id, part }); })
        .catch(() => {}).finally(() => { port.postMessage({ type: "laid-out", id }); finished(); });
      laying = Promise.all([laying, laid]);
      return;
    }
    const { id, project, start, legacyOpening } = data, crowd = !data.early || !crowdCompilesLater(project);
    const reply = (prepared: PreparedInput): void => port.postMessage({ type: "compiled", id, prepared });
    void (async () => {
      const design = !legacyOpening && cache ? await cache.key(project).catch(() => null) : null;
      // A session is kept under the tick its crowd comes in at; one still to be chosen from the clock is not kept yet.
      const from = (tick?: number): string => design + (tick ? "\ncrowd from " + tick : "");
      const whole = design && from(start && "from" in start ? start.from : 0), chosen = start && "tick" in start && (start.tick > 0 || start.rate > 0);
      const key = crowd ? chosen ? null : whole : design && design + "\nwithout crowd";
      if (whole && !crowd && data.early === "if-needed") {
        const ready = await cache?.get(whole).catch(() => null);
        if (ready) return reply(ready);
      }
      if (!crowd && data.early === "if-needed") port.postMessage({ type: "uncached", id });
      const kept = key && await cache?.get(key).catch(() => null);
      if (kept) return reply(kept);
      const prepared = await compile(id, project, crowd, start, !!legacyOpening, data.openingDetails);
      reply(prepared);
      const keep = crowd ? design && from(prepared.input?.settings.crowdFrom) : key;
      if (keep) await cache?.put(keep, prepared).catch(() => {});
    })().catch((error: unknown) => {
      reply({ error: error instanceof Error ? error.message : String(error) });
    }).finally(finished);
  };
}

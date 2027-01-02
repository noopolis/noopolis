// A design's live session input, compiled off the main thread. Compiling a city's session takes most of a second
// (street layout, routing, YAML), so the dock hands the design to a worker that runs this same function and posts
// the input back; the main thread only clones the design out and the input in. Both paths call `prepareSession`,
// so a worker's input is byte-identical to one compiled in the page.
import { cityEnvironment, compileBrowserSession, type ProjectFiles, type Society } from "@noopolis/model";
import { parse } from "yaml";
import { chooseCityData, loadStreetData, provideStreetData, streetLayoutParts, type StreetLayoutPart } from "../../worlds/contract/index.ts";
import { liveSessionFiles, type LateCrowd } from "./live-design.ts";
import { openingTick, type CrowdStart } from "./crowd-start.ts";
import { wholeDay } from "./live-passes.ts";
import { sessionInput } from "./live-input.ts";
import type { SessionInput } from "./live-types.ts";

// A design's session input, keyed by its content, or why it cannot run; nothing when there is nothing to run.
// `crowdLater` marks the design's session without its crowd, which plays while the whole one compiles.
export interface PreparedInput { key?: string; input?: SessionInput; error?: string; crowdLater?: boolean }

// Whether a design has a session to play at all: a cheap check the dock makes before compiling it.
export const hasSession = (project: Society): boolean =>
  !!project.people.length || !!project.worldFiles?.["Simfile"] || !!cityEnvironment(project) || !!project.population || !!project.populationSettings;

/** Whether a design has a crowd (a population) and something else to play without it: its city, transit and agents
 *  compile in a fraction of the crowd's time, so the page can play them first. */
export const crowdCompilesLater = (project: Society): boolean =>
  (project.population !== undefined || project.populationSettings !== undefined)
  && (!!project.people.length || !!project.worldFiles?.["Simfile"] || !!cityEnvironment(project));

// The session reads an agent manifest for who the agent is, its rooms and its tools. Its runtime, model, memory,
// documents and summary are export settings, so the key leaves them out and editing them keeps the run going.
const EXPORT_ONLY = ["runtime", "execution", "memory", "description"] as const;

export function sessionKey(input: SessionInput): string {
  const manifests = Object.fromEntries(Object.entries(input.manifests).map(([path, text]) => {
    const manifest: unknown = parse(text);
    if (!manifest || typeof manifest !== "object" || (manifest as { kind?: unknown }).kind !== "agent") return [path, text];
    const kept: Record<string, unknown> = { ...manifest };
    for (const field of EXPORT_ONLY) delete kept[field];
    if (kept["workspace"] && typeof kept["workspace"] === "object") kept["workspace"] = { ...kept["workspace"], docs: undefined };
    return [path, kept];
  }));
  // A schedule of bulletins changes no one's moves: the playing session takes it in place (live-transmissions.ts).
  // Walk node heights are read off the walk network already keyed, for comparisons only; the world never reads them,
  // so a run saved before they were kept stays the same session.
  return JSON.stringify({ ...input, walkHeights: undefined, manifests, settings: { ...input.settings, transmissions: undefined } });
}

/** A reset starts the original session. Its key identifies that same opening on a reload. */
export function restartSession(prepared: PreparedInput): PreparedInput {
  if (!prepared.input?.laterDays) return prepared;
  const input = wholeDay(prepared.input);
  return { input, key: sessionKey(input) };
}

/** The fields of `value` that differ from `base`. */
const differing = <T extends object>(value: T, base: T): Partial<T> =>
  Object.fromEntries(Object.entries(value).filter(([key, field]) => JSON.stringify(field) !== JSON.stringify(base[key as keyof T]))) as Partial<T>;

/** A design's session input; without `crowd`, the same session with no crowd placed (`crowdLater`). With `start`,
 *  the crowd comes in while the session already plays without it (crowd-start.ts). */
export function prepareSession(project: Society, crowd = true, start?: CrowdStart, legacyOpening = false): PreparedInput {
  const steps = preparing(project, crowd, start, legacyOpening);
  for (let step = steps.next(); ; step = steps.next(start)) if (step.done) return step.value;
}

// The compile, stopping just before the crowd's day opens to be told where the clock is by then.
function* preparing(project: Society, crowd: boolean, start?: CrowdStart, legacyOpening = false): Generator<undefined, PreparedInput, CrowdStart | undefined> {
  try {
    if (!hasSession(project)) return {};
    const late: LateCrowd | undefined = start && {}, began = Date.now();
    const files = compileBrowserSession(project, (design: Society, from: ProjectFiles) => liveSessionFiles(design, from, crowd, late, legacyOpening), !legacyOpening);
    let input = sessionInput(files);
    if (start && late?.open) {
      const spent = Date.now() - began;
      const opened = late.open(openingTick("from" in start ? start : (yield) ?? start, late.people ?? 0, spent));
      if (opened) {
        const always = input;
        input = sessionInput({ ...files, ...opened });
        // Reset and later days use the original opening, even for a fixed-length session.
        input.laterDays = { ...differing(always, input), settings: differing(always.settings, input.settings) };
      }
    }
    return { key: sessionKey(input), input, ...(!crowd && { crowdLater: true }) };
  } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
}

// The same, once the layout's map data (a lazy chunk for a real-map city) is here; `clock` tells where the clock is when
// the crowd's day is about to open.
export async function prepareLoadedSession(project: Society, crowd = true, start?: CrowdStart, clock?: () => Promise<CrowdStart | undefined>, legacyOpening = false): Promise<PreparedInput> {
  try { await loadStreetData(project); } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
  const steps = preparing(project, crowd, start, legacyOpening);
  for (let step = steps.next(); ; step = steps.next(await clock?.())) if (step.done) return step.value;
}

// The compile worker's messages: the page asks with a design and an id, the worker answers with that id; asked for
// an `early` session of a design with a crowd, with the session without its crowd; `start` says when that crowd comes in, and the worker asks for it again (`clock`)
// just before the crowd's day opens. It also lays a design's world
// out: each part of the layout as it is done, then a reply with no part.
export type CompileRequest = { type: "compile"; id: number; project: Society; openingDetails?: boolean; detailed?: boolean; early?: boolean | "if-needed"; start?: CrowdStart | undefined; legacyOpening?: boolean | undefined }
  | { type: "clock"; id: number; start?: CrowdStart | undefined }
  | { type: "lay-out"; id: number; project: Society; detailed?: boolean; oldStops?: boolean | undefined; openingDetails?: boolean }
  | { type: "city-map"; city: string; text: string; paged?: Record<string, string> };
export type CompileReply = { type: "idle" } | { type: "compiled"; id: number; prepared: PreparedInput } | { type: "clock"; id: number } | { type: "uncached"; id: number } | { type: "laid-out"; id: number; part?: StreetLayoutPart };

export interface CompilePort {
  onmessage: ((event: { data: CompileRequest }) => void) | null;
  postMessage(message: CompileReply): void;
}

// Where compiled inputs may be kept between visits (session-cache.ts in the browser worker).
export interface CompileCache {
  key(project: Society): Promise<string | null>;
  get(key: string): Promise<PreparedInput | null>;
  put(key: string, prepared: PreparedInput): Promise<void>;
}

/** Answers compile and layout requests on `port` (the worker's global scope, or a MessagePort in tests), from `cache` when
 *  it holds the design. */
export function attachCompileWorker(port: CompilePort, cache?: CompileCache): void {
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
    .then(() => new Promise((next) => setTimeout(next))).then(() => laying).then(() => prepareLoadedSession(project, crowd, start,
      () => new Promise((told) => { clocks.set(id, told); port.postMessage({ type: "clock", id }); }), legacyOpening));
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
    })().finally(finished);
  };
}

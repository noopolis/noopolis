// A design's live session input, compiled off the main thread. Compiling a city's session takes most of a second
// (street layout, routing, YAML), so the dock hands the design to a worker that runs this same function and posts
// the input back; the main thread only clones the design out and the input in. Both paths call `prepareSession`,
// so a worker's input is byte-identical to one compiled in the page.
import { cityEnvironment, compileBrowserSession, type ProjectFiles, type Society } from "@noopolis/model";
import { parse } from "yaml";
import { chooseCityData, loadStreetData, provideStreetData, streetLayoutParts, type StreetLayoutPart } from "../../worlds/contract/index.ts";
import { liveSessionFiles } from "./live-design.ts";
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

/** A design's session input; without `crowd`, the same session with no crowd placed (`crowdLater`). */
export function prepareSession(project: Society, crowd = true): PreparedInput {
  try {
    if (!hasSession(project)) return {};
    const files = crowd ? liveSessionFiles : (design: Society, from: ProjectFiles) => liveSessionFiles(design, from, false);
    const input = sessionInput(compileBrowserSession(project, files));
    return { key: sessionKey(input), input, ...(!crowd && { crowdLater: true }) };
  } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
}

// The same, once the layout's map data (a lazy chunk for a real-map city) is here.
export const prepareLoadedSession = (project: Society, crowd = true): Promise<PreparedInput> =>
  loadStreetData(project).then(() => prepareSession(project, crowd), (error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }));

// The compile worker's messages: the page asks with a design and an id, the worker answers with that id; asked for
// an `early` session of a design with a crowd, with the session without its crowd. It also lays a design's world
// out: each part of the layout as it is done, then a reply with no part.
export type CompileRequest = { type: "compile"; id: number; project: Society; early?: boolean | "if-needed" }
  | { type: "lay-out"; id: number; project: Society }
  | { type: "city-data"; detailed: boolean }
  | { type: "city-map"; city: string; text: string; paged?: Record<string, string> };
export type CompileReply = { type: "compiled"; id: number; prepared: PreparedInput } | { type: "laid-out"; id: number; part?: StreetLayoutPart };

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
  const compile = (project: Society, crowd = true): Promise<PreparedInput> => loadStreetData(project).catch(() => {})
    .then(() => new Promise((next) => setTimeout(next))).then(() => laying).then(() => prepareLoadedSession(project, crowd));
  port.onmessage = ({ data }) => {
    if (data.type === "city-data") return chooseCityData(data.detailed);
    if (data.type === "city-map") {
      provideStreetData(data);
      return;
    }
    if (data.type === "lay-out") {
      const { id, project } = data;
      const laid = loadStreetData(project).then(() => { for (const part of streetLayoutParts(project)) port.postMessage({ type: "laid-out", id, part }); })
        .catch(() => {}).finally(() => port.postMessage({ type: "laid-out", id }));
      laying = Promise.all([laying, laid]);
      return;
    }
    const { id, project } = data, crowd = !data.early || !crowdCompilesLater(project);
    const reply = (prepared: PreparedInput): void => port.postMessage({ type: "compiled", id, prepared });
    void (async () => {
      const whole = cache && await cache.key(project).catch(() => null), key = whole && (crowd ? whole : whole + "\nwithout crowd");
      if (whole && !crowd && data.early === "if-needed") {
        const ready = await cache?.get(whole).catch(() => null);
        if (ready) return reply(ready);
      }
      const kept = key && await cache?.get(key).catch(() => null);
      if (kept) return reply(kept);
      const prepared = await compile(project, crowd);
      reply(prepared);
      if (key) await cache?.put(key, prepared).catch(() => {});
    })();
  };
}

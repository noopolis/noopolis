// A design's live session input, compiled off the main thread. Compiling a city's session takes most of a second
// (street layout, routing, YAML), so the dock hands the design to a worker that runs this same function and posts
// the input back; the main thread only clones the design out and the input in. Both paths call `prepareSession`,
// so a worker's input is byte-identical to one compiled in the page.
import { cityEnvironment, compileBrowserSession, type Society } from "@noopolis/model";
import { parse } from "yaml";
import { loadStreetData, provideStreetData, streetLayoutParts, type StreetLayoutPart } from "../../worlds/contract/index.ts";
import { liveSessionFiles } from "./live-design.ts";
import { sessionInput } from "./live-input.ts";
import type { SessionInput } from "./live-types.ts";

// A design's session input, keyed by its content, or why it cannot run; nothing when there is nothing to run.
export interface PreparedInput { key?: string; input?: SessionInput; error?: string }

// Whether a design has a session to play at all: a cheap check the dock makes before compiling it.
export const hasSession = (project: Society): boolean =>
  !!project.people.length || !!project.worldFiles?.["Simfile"] || !!cityEnvironment(project) || !!project.population || !!project.populationSettings;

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
  return JSON.stringify({ ...input, manifests });
}

export function prepareSession(project: Society): PreparedInput {
  try {
    if (!hasSession(project)) return {};
    const input = sessionInput(compileBrowserSession(project, liveSessionFiles));
    return { key: sessionKey(input), input };
  } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
}

// The same, once the layout's map data (a lazy chunk for a real-map city) is here.
export const prepareLoadedSession = (project: Society): Promise<PreparedInput> =>
  loadStreetData(project).then(() => prepareSession(project), (error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }));

// The compile worker's messages: the page asks with a design and an id, the worker answers with that id. It also
// lays a design's world out: each part of the layout as it is done, then a reply with no part.
export type CompileRequest = { type: "compile"; id: number; project: Society }
  | { type: "lay-out"; id: number; project: Society }
  | { type: "city-map"; city: string; text: string };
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
  const compile = (project: Society): Promise<PreparedInput> => loadStreetData(project).catch(() => {})
    .then(() => new Promise((next) => setTimeout(next))).then(() => laying).then(() => prepareLoadedSession(project));
  port.onmessage = ({ data }) => {
    if (data.type === "city-map") {
      provideStreetData(data.city, data.text);
      return;
    }
    if (data.type === "lay-out") {
      const { id, project } = data;
      const laid = loadStreetData(project).then(() => { for (const part of streetLayoutParts(project)) port.postMessage({ type: "laid-out", id, part }); })
        .catch(() => {}).finally(() => port.postMessage({ type: "laid-out", id }));
      laying = Promise.all([laying, laid]);
      return;
    }
    const reply = (prepared: PreparedInput): void => port.postMessage({ type: "compiled", id: data.id, prepared });
    if (!cache) return void compile(data.project).then(reply);
    void (async () => {
      const key = await cache.key(data.project).catch(() => null);
      const kept = key && await cache.get(key).catch(() => null);
      if (kept) return reply(kept);
      const prepared = await compile(data.project);
      reply(prepared);
      if (key) await cache.put(key, prepared).catch(() => {});
    })();
  };
}

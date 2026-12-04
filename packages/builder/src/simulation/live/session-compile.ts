// A design's live session input, compiled off the main thread. Compiling Canal Metropolis takes most of a second
// (street layout, routing, YAML), so the dock hands the design to a worker that runs this same function and posts
// the input back; the main thread only clones the design out and the input in. Both paths call `prepareSession`,
// so a worker's input is byte-identical to one compiled in the page.
import { cityEnvironment, compileProject, type Society } from "@noopolis/model";
import { loadStreetData } from "../../worlds/contract/index.ts";
import { liveSessionFiles } from "./live-design.ts";
import { sessionInput } from "./live-input.ts";
import type { SessionInput } from "./live-types.ts";

// A design's session input, keyed by its content, or why it cannot run; nothing when there is nothing to run.
export interface PreparedInput { key?: string; input?: SessionInput; error?: string }

// Whether a design has a session to play at all: a cheap check the dock makes before compiling it.
export const hasSession = (project: Society): boolean =>
  !!project.people.length || !!project.worldFiles?.["Simfile"] || !!cityEnvironment(project);

export function prepareSession(project: Society): PreparedInput {
  try {
    if (!hasSession(project)) return {};
    const input = sessionInput(compileProject(project, liveSessionFiles));
    return { key: JSON.stringify(input), input };
  } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
}

// The same, once the layout's map data (a lazy chunk for a real-map city) is here.
export const prepareLoadedSession = (project: Society): Promise<PreparedInput> =>
  loadStreetData(project).then(() => prepareSession(project), (error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }));

// The compile worker's messages: the page asks with a design and an id, the worker answers with that id.
export interface CompileRequest { type: "compile"; id: number; project: Society }
export interface CompileReply { type: "compiled"; id: number; prepared: PreparedInput }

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

/** Answers compile requests on `port` (the worker's global scope, or a MessagePort in tests), from `cache` when
 *  it holds the design. */
export function attachCompileWorker(port: CompilePort, cache?: CompileCache): void {
  port.onmessage = ({ data }) => {
    if (data.type !== "compile") return;
    const reply = (prepared: PreparedInput): void => port.postMessage({ type: "compiled", id: data.id, prepared });
    if (!cache) return void prepareLoadedSession(data.project).then(reply);
    void (async () => {
      const key = await cache.key(data.project).catch(() => null);
      const kept = key && await cache.get(key).catch(() => null);
      if (kept) return reply(kept);
      const prepared = await prepareLoadedSession(data.project);
      reply(prepared);
      if (key) await cache.put(key, prepared).catch(() => {});
    })();
  };
}

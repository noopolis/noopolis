// The page's side of the session compile worker: one worker for the page, started by the first request, a request
// per design. It lays a real-map world out as the page opens it and compiles the session once the layout is in.
// Where workers are missing (plain Node) or the worker fails, the design compiles (and lays out) in place with the
// same functions.
import type { Society } from "@noopolis/model";
import { adoptStreetLayoutPart, loadStreetData, offlineStreetData, streetLayoutHeavy, type StreetLayoutPart } from "../../worlds/contract/index.ts";
import { prepareLoadedSession, type CompileReply, type CompileRequest, type PreparedInput } from "./session-compile.ts";

let worker: Worker | null | undefined;
let next = 0;
const sentMaps = new Set<string>();
const waiting = new Map<number, { project: Society; done(prepared: PreparedInput): void }>();
const laying = new Map<number, (part?: StreetLayoutPart) => void>();

function handOfflineMap(port: Worker, project: Society): void {
  const offline = offlineStreetData(project);
  if (!offline || sentMaps.has(offline.city)) return;
  sentMaps.add(offline.city);
  port.postMessage({ type: "city-map", ...offline } satisfies CompileRequest);
}

function fallBack(): void {
  worker?.terminate();
  worker = null;
  sentMaps.clear();
  for (const [id, { project, done }] of waiting) {
    waiting.delete(id);
    void prepareLoadedSession(project).then(done);
  }
  for (const take of laying.values()) take();
}

function compiler(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof Worker === "undefined") return (worker = null);
    const started = new Worker(new URL("./session-compile-worker.ts", import.meta.url), { type: "module", name: "Noopolis session compiler" });
    started.onmessage = ({ data }: MessageEvent<CompileReply>) => {
      if (data.type === "laid-out") return laying.get(data.id)?.(data.part);
      const request = waiting.get(data.id);
      waiting.delete(data.id);
      request?.done(data.prepared);
    };
    started.onerror = (event) => { event.preventDefault(); fallBack(); };
    return (worker = started);
  } catch {
    return (worker = null);
  }
}

/** A design's session input, compiled on the worker (or in place where there is none). */
export function compileSession(project: Society): Promise<PreparedInput> {
  const port = compiler();
  if (!port) return prepareLoadedSession(project);
  return new Promise((done) => {
    const id = ++next;
    waiting.set(id, { project, done });
    try {
      handOfflineMap(port, project);
      port.postMessage({ type: "compile", id, project } satisfies CompileRequest);
    }
    catch { fallBack(); }
  });
}

/** Readies a design's world for the page: its data, and a real-map layout worked out on the worker and kept, so the
 *  page lays nothing out. Resolves once the layout is kept; the floors it plans after follow. Where there is no
 *  worker, the page lays the world out when it first builds it. */
export function layOutWorld(project: Society): Promise<void> {
  const loaded = loadStreetData(project), port = streetLayoutHeavy(project) ? compiler() : null;
  if (!port) return loaded;
  return new Promise((done, fail) => {
    const id = ++next;
    let adopted = loaded;
    laying.set(id, (part) => {
      if (!part) laying.delete(id);
      adopted = adopted.then(() => { if (part) adoptStreetLayoutPart(project, part); });
      if (!part || "layout" in part) adopted.then(done, fail);
    });
    try {
      handOfflineMap(port, project);
      port.postMessage({ type: "lay-out", id, project } satisfies CompileRequest);
    }
    catch { fallBack(); }
  });
}

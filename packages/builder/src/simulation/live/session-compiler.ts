// The page's side of the session compile workers: one worker lays a real-map world out as the page opens it and
// compiles the session once the layout is in; a design with a crowd compiles first without it there, while a
// second worker compiles the whole session. Each starts with its first request. Where workers are missing (plain
// Node) or a worker fails, the design compiles (and lays out) in place with the same functions.
import type { Society } from "@noopolis/model";
import { adoptStreetLayoutPart, detailedCityData, isOldStopsProject, loadStreetData, offlineStreetData, streetLayoutHeavy, type StreetLayoutPart } from "../../worlds/contract/index.ts";
import { crowdCompilesLater, prepareLoadedSession, type CompileReply, type CompileRequest, type PreparedInput } from "./session-compile.ts";
import type { CrowdStart } from "./crowd-start.ts";

interface Compiler { name: string; worker?: Worker | null; maps: Set<string>; retry?: boolean }
interface Request { at: Compiler; uncached?: (() => void) | undefined; project: Society; start?: (() => CrowdStart | undefined) | undefined; legacyOpening?: boolean | undefined; beforeSend?: Promise<void> | undefined; done(prepared: PreparedInput): void }

const page: Compiler = { name: "Noopolis session compiler", maps: new Set() };
const crowd: Compiler = { name: "Noopolis crowd compiler", maps: new Set() };
let next = 0;
const waiting = new Map<number, Request>();
const laying = new Map<number, (part?: StreetLayoutPart) => void>();

function handOfflineMap(at: Compiler, port: Worker, project: Society): void {
  const offline = offlineStreetData(project);
  if (!offline || at.maps.has(offline.city)) return;
  at.maps.add(offline.city);
  port.postMessage({ type: "city-map", ...offline } satisfies CompileRequest);
}

/** How long a worker that has only laid a world out waits for the compile that follows an opening. */
const COMPILE_WAIT_MS = 3000;

// A working compiler earns one more start if a later restart fails. The failed request still
// finishes in place. Two consecutive failures leave the page compiling locally.
function stop(at: Compiler, idle = false): void {
  at.worker?.terminate();
  at.maps.clear();
  if (idle || at.retry) delete at.worker;
  else at.worker = null;
  at.retry = idle;
}

function fallBack(at: Compiler): void {
  stop(at);
  for (const [id, request] of waiting) {
    if (request.at !== at) continue;
    waiting.delete(id);
    void Promise.resolve(request.beforeSend).then(() =>
      prepareLoadedSession(request.project, true, request.start?.(), undefined, !!request.legacyOpening)).then(request.done);
  }
  if (at === page) for (const take of laying.values()) take();
}

function compiler(at: Compiler): Worker | null {
  if (at.worker !== undefined) return at.worker;
  try {
    if (typeof Worker === "undefined") return (at.worker = null);
    const started = new Worker(new URL("./session-compile-worker.ts", import.meta.url), { type: "module", name: at.name });
    let compiled = false;
    const rest = (): void => {
      // Another request may have left the page while this reply was in transit.
      if (at.worker !== started || (at === page && laying.size)) return;
      for (const request of waiting.values()) if (request.at === at) return;
      stop(at, true);
    };
    started.onmessage = ({ data }: MessageEvent<CompileReply>) => {
      if (data.type === "idle") return compiled ? rest() : void setTimeout(rest, COMPILE_WAIT_MS);
      if (data.type === "laid-out") return laying.get(data.id)?.(data.part);
      const request = waiting.get(data.id);
      if (data.type === "uncached") return request?.uncached?.();
      if (data.type === "clock") return started.postMessage({ type: "clock", id: data.id, start: request?.start?.() } satisfies CompileRequest);
      compiled = true;
      waiting.delete(data.id);
      request?.done(data.prepared);
    };
    started.onerror = (event) => { event.preventDefault(); if (at.worker === started) fallBack(at); };
    return (at.worker = started);
  } catch {
    stop(at);
    return null;
  }
}

let openingDetailProject: string | undefined;

function ask(
  at: Compiler, project: Society, early = false, start?: () => CrowdStart | undefined, uncached?: () => void,
  legacyOpening = false, beforeSend?: Promise<void>,
): Promise<PreparedInput> {
  const port = compiler(at);
  if (!port) return Promise.resolve(beforeSend).then(() => prepareLoadedSession(project, true, start?.(), undefined, legacyOpening));
  return new Promise((done) => {
    const id = ++next;
    // Reserve this worker's parsed map before the first paint, but send no compile work until the paint.
    waiting.set(id, { at, project, start, uncached, legacyOpening, beforeSend, done });
    const send = (): void => {
      if (!waiting.has(id)) return;
      try {
        handOfflineMap(at, port, project);
        port.postMessage({ type: "compile", id, project, detailed: detailedCityData(), start: start?.(), ...(early && { early: "if-needed" as const }), ...(legacyOpening && { legacyOpening: true }), ...(openingDetailProject === project.id && { openingDetails: true }) } satisfies CompileRequest);
      }
      catch { fallBack(at); }
    };
    if (beforeSend) void beforeSend.then(send);
    else send();
  });
}

/** A design's session input, compiled on a worker (or in place where there is none; both keep what they compile
 *  between visits). With `early`, a design with a crowd hands `early` its session without the crowd first, and
 *  resolves with the whole session once the second worker has it. On a first visit the two compiles can overlap.
 *  `start` says when that crowd comes in, asked again as the compile goes on. */
export async function compileSession(
  project: Society, early?: (prepared: PreparedInput) => void, start?: () => CrowdStart | undefined,
  legacyOpening = false, beforeSend?: Promise<void>,
): Promise<PreparedInput> {
  if (legacyOpening) return ask(page, project, false, start, undefined, true, beforeSend);
  if (!crowdCompilesLater(project)) return ask(page, project, false, undefined, undefined, false, beforeSend);
  if (!early || !compiler(page)) return ask(page, project, false, start, undefined, false, beforeSend);
  // Check for a returning visit first. Otherwise a fast second worker can fill the cache
  // before the first worker reads it, making a new visit look like a returning one.
  let whole: Promise<PreparedInput> | undefined;
  const first = await ask(page, project, true, start, () => {
    const opening = start?.();
    if (opening && "tick" in opening && compiler(crowd)) whole = ask(crowd, project, false, start);
  }, false, beforeSend);
  if (!first.crowdLater) return first;
  if (first.input) early(first);
  return whole ?? ask(crowd, project, false, start);
}

/** Start loading the map and its compiler while the project editor loads. The pane uses both when it mounts. */
export async function prepareWorldMap(project: Society): Promise<void> {
  if (!streetLayoutHeavy(project)) return;
  compiler(page);
  await loadStreetData(project);
}

/** Readies a design's world for the page: its data, and a real-map layout worked out on the worker and kept, so the
 *  page lays nothing out. Resolves once the layout is kept; the floors it plans after follow. Where there is no
 *  worker, the page lays the world out when it first builds it. */
export function layOutWorld(project: Society, oldStops = isOldStopsProject(project.id), prioritizeGround = false, openingDetails = false): Promise<void> {
  if (openingDetails || openingDetailProject !== project.id) openingDetailProject = openingDetails ? project.id : undefined;
  const loaded = loadStreetData(project, prioritizeGround, openingDetails ? "opening" : undefined), port = streetLayoutHeavy(project, oldStops) ? compiler(page) : null;
  if (!port) return loaded;
  return new Promise((done, fail) => {
    const id = ++next;
    let adopted = loaded;
    laying.set(id, (part) => {
      if (!part) laying.delete(id);
      adopted = adopted.then(() => { if (part) adoptStreetLayoutPart(project, part, oldStops); });
      if (!part || "layout" in part) adopted.then(done, fail);
    });
    try {
      handOfflineMap(page, port, project);
      port.postMessage({ type: "lay-out", id, project, detailed: detailedCityData(), ...(oldStops && { oldStops: true }), ...(openingDetails && { openingDetails: true }) } satisfies CompileRequest);
    }
    catch { fallBack(page); }
  });
}

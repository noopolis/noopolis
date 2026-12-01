// The page's side of the session compile worker: one worker for the page, started early so its code is parsed
// while the world loads, and a request per design. Where workers are missing (plain Node) or the worker fails,
// the design compiles in place with the same function.
import type { Society } from "@noopolis/model";
import { prepareSession, type CompileReply, type CompileRequest, type PreparedInput } from "./session-compile.ts";

let worker: Worker | null | undefined;
let next = 0;
const waiting = new Map<number, { project: Society; done(prepared: PreparedInput): void }>();

function fallBack(): void {
  worker?.terminate();
  worker = null;
  for (const [id, { project, done }] of waiting) {
    waiting.delete(id);
    done(prepareSession(project));
  }
}

function compiler(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof Worker === "undefined") return (worker = null);
    const started = new Worker(new URL("./session-compile-worker.ts", import.meta.url), { type: "module", name: "Noopolis session compiler" });
    started.onmessage = ({ data }: MessageEvent<CompileReply>) => {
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

/** Starts the compile worker ahead of the first request, so its code is ready when the world is in. */
export function warmSessionCompiler(): void {
  compiler();
}

/** A design's session input, compiled on the worker (or in place where there is none). */
export function compileSession(project: Society): Promise<PreparedInput> {
  const port = compiler();
  if (!port) return Promise.resolve(prepareSession(project));
  return new Promise((done) => {
    const id = ++next;
    waiting.set(id, { project, done });
    try { port.postMessage({ type: "compile", id, project } satisfies CompileRequest); }
    catch { fallBack(); }
  });
}

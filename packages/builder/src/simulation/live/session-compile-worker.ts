// The session compile worker's entry: the page starts it with `new Worker(new URL(...))`, and it answers every
// compile request with the same function the page would run (session-compile.ts), or with the input a built
// worker kept from an earlier visit (session-cache.ts).
import { installLoadRetry } from "../../worlds/contract/index.ts";
import { cacheSession, cachedSession, sessionCacheKey } from "./session-cache.ts";
import { attachCompileWorker, type CompilePort, type CompileRequest } from "./session-compile.ts";

installLoadRetry();
const port: CompilePort = { onmessage: null, postMessage: (message) => globalThis.postMessage(message) };
globalThis.addEventListener("message", (event: MessageEvent<CompileRequest>) => port.onmessage?.({ data: event.data }));
attachCompileWorker(port, { key: sessionCacheKey, get: cachedSession, put: cacheSession });

// The session compile worker's entry: the page starts it with `new Worker(new URL(...))`, and it answers every
// compile request with the same function the page would run (session-compile.ts), or with the input a built
// worker kept from an earlier visit (session-cache.ts).
import { cacheSession, cachedSession, sessionCacheKey } from "./session-cache.ts";
import { type CompilePort } from "./session-compile.ts";
import { attachCompileWorker } from "./session-compile-port.ts";

declare const self: CompilePort;
attachCompileWorker(self, { key: sessionCacheKey, get: cachedSession, put: cacheSession });

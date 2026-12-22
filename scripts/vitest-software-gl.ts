// Scales Vitest test and hook timeouts on software-WebGL runs using NOOPOLIS_TIMEOUT_FACTOR
// set in vitest.shared.ts. Inactive (not aliased) on machines with hardware graphics.
import * as vitest from "vitest";
export * from "vitest";

const factor = Math.max(1, Number(process.env.NOOPOLIS_TIMEOUT_FACTOR) || 1);

function scaleMs(ms: number): number {
  return Number.isFinite(ms) && ms > 0 ? Math.round(ms * factor) : ms;
}

function scaleTestArgs(args: unknown[]): unknown[] {
  if (factor <= 1) return args;
  const out = [...args];
  if (typeof out[1] === "number") {
    out[1] = scaleMs(out[1]);
  } else if (out[1] && typeof out[1] === "object" && "timeout" in out[1]) {
    const opts = out[1] as { timeout?: unknown };
    if (typeof opts.timeout === "number") out[1] = { ...opts, timeout: scaleMs(opts.timeout) };
  }
  if (typeof out[2] === "number") out[2] = scaleMs(out[2]);
  return out;
}

function wrapCollector<T extends (...args: never[]) => unknown>(fn: T): T {
  if (factor <= 1) return fn;
  const wrapped = new Proxy(fn, {
    apply(target, thisArg, argList) {
      return Reflect.apply(target, thisArg, scaleTestArgs(argList));
    },
    get(target, prop, receiver) {
      const val: unknown = Reflect.get(target, prop, receiver);
      if (typeof val !== "function") return val;
      if (prop === "skipIf" || prop === "runIf" || prop === "each" || prop === "for") {
        return (...outer: unknown[]) => {
          const inner: unknown = (val as (...a: unknown[]) => unknown).apply(target, outer);
          return typeof inner === "function" ? wrapCollector(inner as T) : inner;
        };
      }
      if (prop === "only" || prop === "concurrent" || prop === "sequential" || prop === "fails") {
        return wrapCollector(val as T);
      }
      return val;
    },
  });
  return wrapped;
}

function wrapHook<T extends (fn: never, timeout?: number) => unknown>(hook: T): T {
  if (factor <= 1) return hook;
  return ((fn: never, timeout?: number) => hook(fn, typeof timeout === "number" ? scaleMs(timeout) : timeout)) as T;
}

export const test = wrapCollector(vitest.test);
export const it = wrapCollector(vitest.it);
export const beforeAll = wrapHook(vitest.beforeAll);
export const afterAll = wrapHook(vitest.afterAll);
export const beforeEach = wrapHook(vitest.beforeEach);
export const afterEach = wrapHook(vitest.afterEach);

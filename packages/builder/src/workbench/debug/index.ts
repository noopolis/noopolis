// The debug pointer (`?debug`): a lazy chunk the app loads only when the address asks for it. The pointer codec loads
// in plain Node too (scripts/open-debug-pointer.ts), so the panel comes in only when it mounts.
import type { DebugHost } from "./debug-host.ts";

export type { DebugHost } from "./debug-host.ts";
export { decodePointer, designHash, encodePointer, findPointer, pointerUrl, POINTER_PARAM, type DebugPointer } from "./pointer.ts";

/** Mounts the panel beside the app and opens the pointer in `address`; resolves to its unmount. */
export async function mountDebug(address: string, host: DebugHost): Promise<() => void> {
  const { mountDebug: mount } = await import("./mount.tsx");
  return mount(address, host);
}

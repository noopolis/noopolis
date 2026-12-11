// The debug pointer (`?debug`): a lazy chunk the app loads only when the address asks for it.
export type { DebugHost } from "./debug-host.ts";
export { mountDebug } from "./mount.tsx";
export { decodePointer, designHash, encodePointer, findPointer, pointerUrl, POINTER_PARAM, type DebugPointer } from "./pointer.ts";

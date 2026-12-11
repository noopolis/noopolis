// Mounts the debug panel on its own root beside the app, opening the pointer the address carries, if any.
import * as React from "react";
import { createRoot } from "react-dom/client";
import "./debug.css";
import type { DebugHost } from "./debug-host.ts";
import { DebugPanel } from "./DebugPanel.tsx";
import { decodePointer, POINTER_PARAM } from "./pointer.ts";

// `address` is the page's address as it opened, before the app rewrote it.
export function mountDebug(address: string, host: DebugHost): () => void {
  const value = new URL(address).searchParams.get(POINTER_PARAM), initial = value ? decodePointer(value) : undefined;
  const element = document.createElement("div");
  element.className = "debug-root";
  document.body.append(element);
  const root = createRoot(element);
  root.render(<DebugPanel host={host} initial={initial} />);
  return () => { root.unmount(); element.remove(); };
}

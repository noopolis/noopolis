// The world engines and three.js load on demand, in their own chunk: the shell paints without them, and a
// page that never draws a world never downloads them. Once loaded, every caller gets them synchronously.
import * as React from "react";

export type Worlds = typeof import("../../worlds/manifest.ts");

let ready: Worlds | null = null;
let pending: Promise<Worlds> | null = null;

export function loadWorlds(): Promise<Worlds> {
  pending ??= import("../../worlds/manifest.ts").then((worlds) => (ready = worlds), (error: unknown) => {
    // A failed download (a dropped connection) is tried again by the next caller.
    pending = null;
    throw error;
  });
  return pending;
}

// Resolves once a download the page already started has finished (or failed); at once when none has.
export const worldsSettled = (): Promise<void> => (pending ?? Promise.resolve()).then(() => {}, () => {});

// The engines when they are already here, without waiting.
export const loadedWorlds = (): Worlds | null => ready;

// Runs `use` with the engines: at once when they are loaded, otherwise once they arrive. A failed load leaves
// the placeholder in place; the next view that needs the engines asks again.
export function withWorlds(use: (worlds: Worlds) => void): void {
  if (ready) use(ready);
  else loadWorlds().then(use, () => {});
}

// The engines for a component's render: null until they arrive, then the component renders again.
export function useWorlds(): Worlds | null {
  const [worlds, setWorlds] = React.useState(ready);
  React.useEffect(() => {
    if (!worlds) withWorlds(setWorlds);
  }, [worlds]);
  return worlds;
}

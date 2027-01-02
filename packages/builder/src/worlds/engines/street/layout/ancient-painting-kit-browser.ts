import type { AncientPaintingKit } from "./ancient-paintings-types.ts";

const kits = new Map<string, AncientPaintingKit>();
const pending = new Map<string, Promise<void>>();
const loaders = new Map([
  ["rome", () => import("./rome-painting-kit.ts")],
  ["pompeii", () => import("./pompeii-painting-kit.ts")],
]);

export const cityPaintingKit = (id: string): AncientPaintingKit | undefined => kits.get(id);

export function loadCityPaintings(id: string): Promise<void> {
  const load = loaders.get(id);
  if (!load || kits.has(id)) return Promise.resolve();
  const existing = pending.get(id);
  if (existing) return existing;
  const opening = load().then(({ paintingKit }) => { kits.set(id, paintingKit); })
    .finally(() => { pending.delete(id); });
  pending.set(id, opening);
  return opening;
}

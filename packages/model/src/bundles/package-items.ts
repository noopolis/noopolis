// What simulation packages give agents (docs/banking.md, "Items by package"). Base items are always offered; a package
// adds its own item presets while it is installed. Removing a package leaves the items agents hold valid: they are only
// no longer offered. The item picker reads `offeredItemPresets`; the run reads `installedPackages`.
import type { AttachedBundle, Item } from "./bundle-schema.ts";
import { bankingInstalled, bankingPackage, CREDIT_CARD, DEBIT_CARD } from "./banking.ts";
import { packageItemBundles } from "./banking-bundles.ts";
import { CASH, findItem, itemPresets } from "./items.ts";

export type ItemPreset = () => Omit<Item, "id">;
type Project = { liveSession?: Record<string, unknown> | undefined } | null | undefined;

/** One simulation package with content of its own: whether a project has it installed, and the items it offers. */
export interface PackageContent { id: string; installed: (project: Project) => boolean; items: Readonly<Record<string, ItemPreset>> }

export const packageContents: readonly PackageContent[] = [
  {
    id: bankingPackage.id, installed: bankingInstalled,
    items: {
      [DEBIT_CARD]: () => ({ kind: "token", label: DEBIT_CARD, count: 1 }),
      [CREDIT_CARD]: () => ({ kind: "token", label: CREDIT_CARD, count: 1 }),
    },
  },
];

/** The ids of the packages a project has installed, for the run and for the bundle picker. */
export const installedPackages = (project: Project): string[] =>
  packageContents.filter((entry) => entry.installed(project)).map((entry) => entry.id);

/** The items the editor offers an agent: the base presets, then those of each installed package. */
export function offeredItemPresets(project: Project): Record<string, ItemPreset> {
  const out: Record<string, ItemPreset> = { ...itemPresets };
  for (const entry of packageContents) if (entry.installed(project)) Object.assign(out, entry.items);
  return out;
}

/** A held item's bundles in a run: its own, then those an installed package adds to items of its label (a phone banks). */
export function heldItemBundles(item: Pick<Item, "label" | "bundles">, packages: readonly string[]): AttachedBundle[] {
  const added = packages.flatMap((id) => packageItemBundles[id]?.[item.label.trim().toLowerCase()] ?? []);
  return [...item.bundles ?? [], ...added.filter((id) => !item.bundles?.some((own) => own.bundle === id)).map((bundle) => ({ bundle }))];
}

/** Cash each adult starts with once Banking is installed, so a counter that takes cash can sell to them. */
export const STARTING_CASH = 20;

/** What installing Banking gives the people of a city so its counters can sell to them: each adult who holds no debit
 * card gets one, and each who holds no cash gets cash, as starting items their Bank section and item list show and
 * change. Children get nothing. Returns how many people it gave something. */
export function fillWallets(people: { id: string; items?: Item[] | undefined; householdRole?: string | undefined }[]): number {
  let given = 0;
  for (const person of people) {
    if (person.householdRole === "child") continue;
    const items = person.items ?? [], add: Item[] = [];
    if (!findItem(items, DEBIT_CARD)) add.push({ id: person.id + "-debit-card", kind: "token", label: DEBIT_CARD, count: 1 });
    if (!findItem(items, CASH)) add.push({ id: person.id + "-cash", kind: "money", label: CASH, count: STARTING_CASH });
    if (!add.length) continue;
    person.items = [...items, ...add];
    given += 1;
  }
  return given;
}

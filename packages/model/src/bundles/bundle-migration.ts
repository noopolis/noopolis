// Today's networks as bundles (TOOLS_DESIGN.md section 7): a place's `placeNetworks` becomes a network-access bundle
// on that place (after a room-with-rules space when it had no bundles), and `phone: true` becomes a phone item with
// network-access. `validateSociety` runs it on every load, so saved projects open in the new form. It also drops
// bundles that were retired: card payments, since every counter takes cards while Banking is installed.
import type { Society } from "../project/schema.ts";
import type { AttachedBundle } from "./bundle-schema.ts";
import { itemPresets } from "./items.ts";
import { defaultBundles } from "./place-setup.ts";

const NETWORK_ACCESS = "network-access";
const RETIRED = new Set(["card-payments"]);

/** Moves every old network field into bundles and items, and drops retired bundles; returns how many fields changed. */
export function migrateNetworks(society: Society): number {
  let moved = 0;
  for (const team of society.teams) {
    if (team.bundles?.some((entry) => RETIRED.has(entry.bundle))) {
      const kept = team.bundles.filter((entry) => !RETIRED.has(entry.bundle));
      if (kept.length) team.bundles = kept;
      else delete team.bundles;
      moved += 1;
    }
    const recipes = team.placeNetworks;
    if (!recipes) continue;
    delete team.placeNetworks;
    moved += 1;
    if (!recipes.length) continue;
    const bundles: AttachedBundle[] = team.bundles?.length ? [...team.bundles] : defaultBundles(false);
    const access = bundles.find((entry) => entry.bundle === NETWORK_ACCESS);
    const had = access?.params?.networks;
    const merged = [...new Set([...(Array.isArray(had) ? had.filter((r): r is string => typeof r === "string") : []), ...recipes])];
    if (access) access.params = { ...access.params, networks: merged };
    else bundles.push({ bundle: NETWORK_ACCESS, params: { networks: merged } });
    team.bundles = bundles;
  }
  for (const person of society.people) {
    if (person.phone === undefined) continue;
    const phone = person.phone;
    delete person.phone;
    moved += 1;
    if (!phone || person.items?.some((item) => item.kind === "tool" && /phone/i.test(item.label))) continue;
    person.items = [...person.items ?? [], { id: person.id + "-phone", ...itemPresets.phone?.() ?? { kind: "tool", label: "phone", count: 1 } }];
  }
  return moved;
}

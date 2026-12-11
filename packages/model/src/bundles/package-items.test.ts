import { describe, expect, it } from "vitest";
import { installBanking, removeBanking } from "./banking.ts";
import type { Item } from "./bundle-schema.ts";
import { fillWallets, heldItemBundles, installedPackages, offeredItemPresets } from "./package-items.ts";
import { itemPresets } from "./items.ts";
import { offeredBundles } from "./starter-bundles.ts";
import { placeSetup } from "./place-setup.ts";

describe("items by package", () => {
  it("offers the base items always and a package's items only while it is installed", () => {
    const project: { liveSession?: Record<string, unknown> } = {};
    expect(Object.keys(offeredItemPresets(project))).toEqual(Object.keys(itemPresets));
    installBanking(project);
    expect(installedPackages(project)).toEqual(["banking"]);
    expect(Object.keys(offeredItemPresets(project))).toEqual([...Object.keys(itemPresets), "debit card", "credit card"]);
    expect(offeredItemPresets(project)["debit card"]?.()).toEqual({ kind: "token", label: "debit card", count: 1 });
    removeBanking(project);
    expect(Object.keys(offeredItemPresets(project))).toEqual(Object.keys(itemPresets));
    expect(project.liveSession).toEqual({});
  });

  it("offers and runs a package's bundles only while it is installed", () => {
    expect(offeredBundles("place").map((bundle) => bundle.id)).not.toContain("cash-machine");
    expect(offeredBundles("place", ["banking"]).map((bundle) => bundle.id)).toEqual(expect.arrayContaining(["cash-machine", "payroll"]));
    expect(placeSetup([{ bundle: "room-with-rules" }, { bundle: "cash-machine" }], { packages: [] }).things).toEqual([]);
    expect(placeSetup([{ bundle: "room-with-rules" }, { bundle: "cash-machine" }], { packages: ["banking"] }).things).toHaveLength(1);
  });

  it("adds phone banking to every phone while banking is installed", () => {
    expect(heldItemBundles({ label: "phone", bundles: [{ bundle: "network-access" }] }, ["banking"]).map((entry) => entry.bundle)).toEqual(["network-access", "phone-banking"]);
    expect(heldItemBundles({ label: "phone" }, [])).toEqual([]);
    expect(heldItemBundles({ label: "laptop" }, ["banking"])).toEqual([]);
  });
});

describe("installing Banking fills the wallets", () => {
  it("gives each adult a debit card and some cash once, and children nothing", () => {
    const people: { id: string; items?: Item[]; householdRole?: string }[] = [{ id: "lea" }, { id: "kid", householdRole: "child" },
      { id: "max", items: [{ id: "c", kind: "money", label: "cash", count: 3 }] }];
    expect(fillWallets(people)).toBe(2);
    expect(people.map((person) => (person.items ?? []).map((item) => item.label + " " + item.count))).toEqual([["debit card 1", "cash 20"], [], ["cash 3", "debit card 1"]]);
    expect(fillWallets(people)).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { emptySociety, teamFields } from "../project/model.ts";
import { reachableNetworks, societyNetworks } from "../project/networks.ts";
import { validateSociety } from "../project/validation.ts";
import { previewWake } from "./place-preview.ts";

function oldProject() {
  const s = emptySociety("Town");
  s.teams.push(
    { ...teamFields("cafe", "Brewed"), groupType: "Organization", placeNetworks: ["internet", "intranet"] },
    { ...teamFields("home", "Flat"), groupType: "Household", placeNetworks: ["household"] },
  );
  s.people.push(
    { id: "max", name: "Max", role: "Barista", story: "", goal: "", instructions: "", teamIds: ["cafe"], tools: [] },
    { id: "dev", name: "Dev", role: "", story: "", goal: "", instructions: "", teamIds: ["home"], tools: [], phone: true },
  );
  return s;
}

describe("network migration", () => {
  it("drops the retired card payments bundle: every counter takes cards while Banking is installed", () => {
    const s = oldProject();
    const cafe = s.teams.find((t) => t.id === "cafe");
    if (cafe) cafe.bundles = [{ bundle: "room-with-rules" }, { bundle: "card-payments" }];
    const home = s.teams.find((t) => t.id === "home");
    if (home) home.bundles = [{ bundle: "card-payments" }];
    const next = validateSociety(JSON.parse(JSON.stringify(s)));
    expect(next.teams.find((t) => t.id === "cafe")?.bundles?.map((entry) => entry.bundle)).toEqual(["room-with-rules", "network-access"]);
    expect(next.teams.find((t) => t.id === "home")?.bundles).toEqual([{ bundle: "room-with-rules" }, { bundle: "network-access", params: { networks: ["household"] } }]);
  });

  it("turns placeNetworks into a network-access bundle and phone into a phone item", () => {
    const s = validateSociety(JSON.parse(JSON.stringify(oldProject())));
    const cafe = s.teams.find((t) => t.id === "cafe");
    expect(cafe?.placeNetworks).toBeUndefined();
    expect(cafe?.bundles).toEqual([{ bundle: "room-with-rules" }, { bundle: "network-access", params: { networks: ["internet", "intranet"] } }]);
    const dev = s.people.find((p) => p.id === "dev");
    expect(dev?.phone).toBeUndefined();
    expect(dev?.items).toEqual([{ id: "dev-phone", kind: "tool", label: "phone", count: 1, bundles: [{ bundle: "network-access", params: { networks: ["internet"] } }] }]);
  });

  it("keeps the same networks and reach as before", () => {
    const s = validateSociety(JSON.parse(JSON.stringify(oldProject())));
    expect(societyNetworks(s).map((n) => n.id)).toEqual(["internet", "intranet-cafe", "household-home"]);
    const dev = s.people.find((p) => p.id === "dev");
    expect(dev && reachableNetworks(societyNetworks(s), dev, { place: "home", moving: false }).map((n) => n.id + ":" + n.how)).toEqual(["internet:item", "household-home:here"]);
    expect(reachableNetworks(societyNetworks(s), { id: "max" }, { moving: true })).toEqual([]);
  });

  it("previews the wake for an agent at the place with fixed headings", () => {
    const s = validateSociety(JSON.parse(JSON.stringify(oldProject())));
    const cafe = s.teams.find((t) => t.id === "cafe");
    const text = cafe ? previewWake(s, cafe, s.people.find((p) => p.id === "dev")) : "";
    expect(text.split("\n").map((row) => row.split(":")[0])).toEqual(["09", "Rules", "People", "Things", "Holding", "Reach", "New", "Exits", "What do you do?"]);
    expect(text).toContain("Holding: phone");
    expect(text).toContain("Reach: Internet");
  });
});

it("previews only the household supplies within reach of the first spot", () => {
  const s = oldProject();
  const home = s.teams.find(t => t.id === "home");
  if (!home) throw Error("missing fixture home");
  const preview = (spot: string) => {
    home.bundles = [
      { bundle: "room-with-rules", params: { spots: [spot], entryItems: ["shopping bag"] } },
      { bundle: "household-items", params: { desk: ["a pen"], fridge: ["pencils"] } },
    ];
    return previewWake(s, home, undefined);
  };
  expect(preview("kitchen")).toContain("pencils on the fridge (take)");
  expect(preview("kitchen")).not.toContain("a pen");
  expect(preview("studio")).toContain("a pen on the desk (take)");
  expect(preview("living room")).toContain("shopping bag at the doorway (take)");
  expect(preview("bedroom")).not.toMatch(/pencils|shopping bag|a pen/);
});

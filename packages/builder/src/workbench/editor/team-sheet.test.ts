import { describe, expect, it } from "vitest";
import { amsterdamSociety } from "../../simulation/cities/index.ts";
import { teamOverview } from "./team-overview.ts";
import { teamSheet } from "./team-sheet.ts";

describe("teamSheet", () => {
  const s = amsterdamSociety(), model = teamOverview(s);
  if (!model) throw Error("Amsterdam has an overview");

  it("lists the city's featured places, each opening its own sheet", () => {
    const city = teamSheet(s, model, model.hub.id);
    expect(city).toMatchObject({ kind: "city", title: "Amsterdam", subtitle: "City · 63 people · 23 places", art: "city" });
    expect(city?.rows.map((r) => [r.title, r.open])).toEqual(model.places.map((p) => [p.name, p.id]));
  });

  it("ties a person to the household and the work place", () => {
    const anneke = teamSheet(s, model, "anneke-de-vries");
    expect(anneke).toMatchObject({ kind: "person", title: "Anneke de Vries" });
    expect(anneke?.rows[0]).toMatchObject({ title: "De Vries household", detail: "Lives with Pieter and Sem", open: model.household.id });
    expect(anneke?.rows[1]?.detail).toBe("Nurse here");
  });

  it("lists the household's members and a place's staff with the city", () => {
    const home = teamSheet(s, model, model.household.id);
    expect(home?.rows.map((r) => r.title)).toEqual(["Pieter", "Anneke", "Sem"]);
    const bank = teamSheet(s, model, model.places[0]?.id ?? "");
    expect(bank).toMatchObject({ kind: "place", art: "bank" });
    expect(bank?.rows.at(-1)).toMatchObject({ title: "Amsterdam", open: model.hub.id });
  });

  it("has no sheet for a node outside the overview", () => {
    expect(teamSheet(s, model, "nobody")).toBeNull();
  });
});

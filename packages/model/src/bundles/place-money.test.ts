import { describe, expect, it } from "vitest";
import { emptySociety } from "../project/model.ts";
import type { Society, Team } from "../project/schema.ts";
import { placeMoney, setPayroll, setTakesCards } from "./place-money.ts";

const cafe = (): { s: Society; team: Team } => {
  const team: Team = { id: "cafe", name: "Cafe", parentId: null, color: "gold", description: "", mode: "swarm", leadId: null, dynamics: "", groupType: "Team" };
  const s: Society = { ...emptySociety("S"), teams: [team], people: [
    { id: "max", name: "Max", role: "", portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [], teamIds: ["cafe"] },
  ] };
  return { s, team };
};

describe("a place's money from its sidebar", () => {
  it("turns on cards and wages over the counter and payroll bundles, and reads them back", () => {
    const { s, team } = cafe();
    expect(placeMoney(s, team)).toEqual({ banking: false, takesCards: false, staff: [] });
    setTakesCards(team, true);
    expect(team.bundles?.map((entry) => entry.bundle)).toEqual(["room-with-rules", "counter-service"]);
    setPayroll(team, {});
    s.liveSession = { banking: { balance: 100, creditLimit: 200 } };
    expect(placeMoney(s, team)).toEqual({ banking: true, takesCards: true, payroll: { till: 500, wage: 60, payday: 18 }, staff: ["max"] });
    setPayroll(team, { wage: 75, payday: 30 });
    expect(placeMoney(s, team).payroll).toEqual({ till: 500, wage: 75, payday: 23 });
    setPayroll(team, null);
    setTakesCards(team, false);
    expect(team.bundles?.map((entry) => entry.bundle)).toEqual(["room-with-rules"]);
    expect(placeMoney(s, team)).toEqual({ banking: true, takesCards: false, staff: [] });
  });
});

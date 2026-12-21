import { describe, expect, it } from "vitest";
import { bankingInstalled, offeredItemPresets, validateSociety, type Person } from "@noopolis/model";
import { blankProject } from "./projects.ts";
import { installWorldPackage, removeTransportPackage, transportAction, worldPackages } from "../world/index.ts";

const ana: Person = {
  id: "ana", name: "Ana", role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [],
  items: [{ id: "d", kind: "token", label: "debit card", count: 1 }], bank: { balance: 40 },
};

describe("the Banking package", () => {
  it("is listed, adds and removes from the city, and gates the cards the item picker offers", () => {
    const project = blankProject("Bank town");
    expect(worldPackages.map((entry) => entry.id)).toContain("banking");
    expect(transportAction(project, "banking")).toMatchObject({ action: "world-package" });
    installWorldPackage(project, "banking");
    expect(bankingInstalled(project)).toBe(true);
    expect(() => installWorldPackage(project, "banking")).toThrow("Banking is already installed.");
    expect(transportAction(project, "banking")).toMatchObject({ action: "remove-world-package" });
    expect(Object.keys(offeredItemPresets(project))).toContain("debit card");
    project.people.push(structuredClone(ana));
    removeTransportPackage(project, "banking");
    expect(bankingInstalled(project)).toBe(false);
    expect(Object.keys(offeredItemPresets(project))).not.toContain("debit card");
    expect(project.people.find((person) => person.id === "ana")?.items?.[0]?.label).toBe("debit card");
  });

  it("keeps saved accounts and cards valid in the project schema, installed or not", () => {
    const project = blankProject("Bank town");
    project.people.push(structuredClone(ana));
    installWorldPackage(project, "banking");
    expect(() => validateSociety(project)).not.toThrow();
    removeTransportPackage(project, "banking");
    expect(() => validateSociety(project)).not.toThrow();
  });
});

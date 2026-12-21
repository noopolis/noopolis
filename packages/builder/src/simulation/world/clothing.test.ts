import { describe, expect, it } from "vitest";
import { clothingInstalled, emptySociety, readClothing, type Society } from "@noopolis/model";
import { installClothing, removeClothing, saveClothing } from "./clothing.ts";
import { installWorldPackage, removeTransportPackage, transportAction, worldPackages } from "./simulation.ts";

const city = (): Society => ({ ...emptySociety("C"), liveSession: { weather: true } });

describe("the Clothing package", () => {
  it("is listed with the other simulation packages", () => {
    expect(worldPackages.map((item) => item.id)).toContain("clothing");
  });

  it("installs with the era's population and removes without touching other settings", () => {
    const project = city();
    expect(transportAction(project, "clothing")).toMatchObject({ action: "world-package" });
    installWorldPackage(project, "clothing");
    expect(readClothing(project)).toEqual({ era: "modern" });
    expect(transportAction(project, "clothing")).toMatchObject({ action: "remove-world-package" });
    expect(() => installClothing(project)).toThrow("already installed");
    removeTransportPackage(project, "clothing");
    expect(clothingInstalled(project)).toBe(false);
    expect(project.liveSession).toEqual({ weather: true });
    removeClothing(project);
  });

  it("checks settings before saving them", () => {
    const project = city();
    saveClothing(project, { coatBelowC: 8 });
    expect(readClothing(project)).toEqual({ coatBelowC: 8 });
    expect(() => saveClothing(project, { coatBelowC: 99 })).toThrow("Clothing settings");
  });
});

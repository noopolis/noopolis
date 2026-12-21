// The Clothing package on a project: installing it dresses residents by the population of the world's era, removing
// it takes the outfits out of the run. A person's own clothes stay in the project, dormant, until it comes back.
import { clothingInstalled, clothingPackage, readClothing, type ClothingSettings, type Society } from "@noopolis/model";
import { historicalWorld } from "./world-transport.ts";

export function installClothing(project: Society): void {
  if (clothingInstalled(project)) throw Error(clothingPackage.name + " is already installed.");
  const settings: ClothingSettings = { era: historicalWorld(project) ? "historical" : "modern" };
  project.liveSession = { ...project.liveSession, clothing: settings };
}

export function removeClothing(project: Society): void {
  if (!project.liveSession) return;
  const rest = { ...project.liveSession };
  delete rest.clothing;
  project.liveSession = rest;
}

/** Saves the package's settings after checking them. */
export function saveClothing(project: Society, settings: ClothingSettings): void {
  readClothing({ id: project.id, liveSession: { clothing: settings } });
  project.liveSession = { ...project.liveSession, clothing: settings };
}

// @ts-check
// The Node implementation of #registry. Vite serves the same exports from scripts/vite-marketplace.ts.
import { loadOrganizations, loadRegistry } from "./marketplace-source.js";

export { loadOrganizations, loadRegistry, marketplaceRepository } from "./marketplace-source.js";
export const organizationExamples = await loadOrganizations();
const registry = await loadRegistry();
export const registryEntries = registry.entries;
export const registryProjects = registry.projects;

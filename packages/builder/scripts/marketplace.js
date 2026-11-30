// @ts-check
import { loadOrganizations } from "./marketplace-source.js";

export { loadOrganizations, marketplaceRepository } from "./marketplace-source.js";
export const organizationExamples = await loadOrganizations();

import { organizationExamples } from "#marketplace-organizations";
import { captureTemplate } from "./templates.js";
import { familyPresets } from "./family-presets.js";
import { mindPresets } from "./jungian-mind.js";
import { applyDailyRoutines } from "./daily-routines.js";

// These four teams were individually addressable in early versions of the editor.
const originalOrganizations = new Set([
  "clank-and-slop",
  "local-newsroom",
  "product-studio",
  "ward-assembly",
]);
const originalTeams = new Set([
  "product-studio/development",
  "product-studio/design-research",
  "local-newsroom/news-desk",
  "local-newsroom/field-reporting",
]);

export const presets = organizationExamples
  .flatMap(({ slug, design }) => {
    const root = design.teams.find((team) => team.id === design.rootGroupId);
    const id = originalOrganizations.has(slug) ? "preset-" + slug : "marketplace:" + slug;
    const template = captureTemplate(design, root, id);
    template.marketplaceSlug = slug;
    const subteams = design.teams.filter((team) => originalTeams.has(slug + "/" + team.id));
    return [template, ...subteams.map((team) => captureTemplate(design, team, "preset-" + team.id))];
  })
  .concat(structuredClone(familyPresets), structuredClone(mindPresets))
  .map(template => {
    const project = { ...template.projectSettings, ...template, rootGroupId: template.root,
      projectType: template.marketplaceSlug ? "organization" : "team" };
    applyDailyRoutines(project);
    return template;
  });

export function presetParent(s, u) {
  const id = u.presetParent ?? u.focus;
  return s.teams.some((t) => t.id === id) ? id : null;
}

import { emptyWorkspace, reidProject } from "@noopolis/model";
import { expect, test, vi } from "vitest";
import { morningStart, projectFromTemplate, projectTemplates, societyPreset } from "../../simulation/catalog/index.ts";
import { newSimulationLaunch, publishedPickerLaunch } from "./new-simulation-launch.ts";
import { buildNewSimItems } from "./new-simulation-items.ts";
import { cityStarts } from "./start-choices.ts";

test("each published card creates the same default project as its picker choice", () => {
  vi.stubGlobal("location", new URL("https://picker.example/"));
  try {
    const data = { ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] };
    const templates = projectTemplates(data);
    let matched = 0;
    for (const item of buildNewSimItems(data)) {
      const plan = publishedPickerLaunch(item);
      const preset = item.city ? cityStarts(item.city)[0] : item.preset;
      if (!plan) {
        expect(newSimulationLaunch(item).template?.startsWith("society-") && item.kind === "society").toBeFalsy();
        continue;
      }
      const templateId = preset?.id.replace(/^template:/, "") ?? item.templateId;
      const title = item.city && preset ? preset.name : item.name;
      expect(plan).toEqual({ name: title, template: templateId });
      const direct = reidProject(projectFromTemplate(societyPreset(plan.template), plan.name), "start");
      const hydrated = reidProject(projectFromTemplate(templates.find((template) => template.id === templateId), title), "start");
      morningStart(direct);
      morningStart(hydrated);
      expect(direct).toEqual(hydrated);
      matched++;
    }
    expect(matched).toBeGreaterThan(10);
  } finally { vi.unstubAllGlobals(); }
});

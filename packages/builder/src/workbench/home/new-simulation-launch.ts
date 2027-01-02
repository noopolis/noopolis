import type { NewSimItem } from "./new-simulation-items.ts";
import { cityStarts, defaultName, TEMPLATE, type PresetOption } from "./start-choices.ts";

interface LaunchChoice {
  populated: boolean;
  preset?: PresetOption | undefined;
  area?: { id: string; name: string } | undefined;
}

function defaultChoice(item: NewSimItem): LaunchChoice {
  const preset = item.city ? cityStarts(item.city)[0] : item.preset;
  const populated = item.city ? !!preset : !!item.templateId;
  return { preset: populated ? preset : undefined, populated };
}

/** Resolve the same launch arguments for the published card and the interactive picker. */
export function newSimulationLaunch(item: NewSimItem, { populated, preset, area }: LaunchChoice = defaultChoice(item)) {
  const name = item.id === "" || item.id.startsWith("empty-") ? item.name
    : item.city ? (populated && preset ? preset.name : area?.name ?? item.city.name)
    : item.templateId && populated ? item.name : defaultName(item.worldId ? item.name : undefined, undefined);
  const template = (preset && (preset.id.startsWith(TEMPLATE) ? preset.id.slice(TEMPLATE.length) : preset.id)) ?? (populated ? item.templateId : undefined);
  return { name, template, world: template ? "" : item.worldId, area: template ? undefined : area?.id };
}

/** Custom and empty starts still use the full picker for their options. */
export function publishedPickerLaunch(item: NewSimItem): { name: string; template: string } | undefined {
  const { name, template } = newSimulationLaunch(item);
  if (item.kind === "society" && template?.startsWith("society-")) return { name, template };
}

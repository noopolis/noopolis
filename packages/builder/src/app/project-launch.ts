import { readCardData } from "./picker-boot.ts";
import { clearOpeningEditor, showOpeningEditor } from "./picker-opening.ts";

type ProjectLaunch = (name: string, type: string, world: string, template?: string, area?: string) => Promise<void>;
type PickerLaunch = (...args: [...Parameters<ProjectLaunch>, recover?: () => void]) => void;

export function projectLauncher(launch: ProjectLaunch, report: (error: unknown) => void): PickerLaunch {
  let pending = false;
  return (name, type, world, template, area, recover) => {
    if (pending) return;
    pending = true;
    const card = template && readCardData().find((card) =>
      card.choiceId === "template:" + template && card.kind === "society" && card.layout);
    if (card) showOpeningEditor(name, card);
    void launch(name, type, world, template, area).catch((error: unknown) => {
      recover?.();
      clearOpeningEditor();
      report(error);
    }).finally(() => { pending = false; });
  };
}

type PickerFrame = Pick<HTMLElement, "dataset" | "hasAttribute" | "setAttribute" | "removeAttribute" | "querySelector">;

/** Start the published choice once. Other intents still hydrate the full picker. */
export function launchPublishedCard(frame: PickerFrame, launch: PickerLaunch, hasCustomPresets = false): boolean {
  if (frame.dataset["pickerIntent"] !== "launch") return false;
  const card = readCardData().find(({ choiceId }) => choiceId === frame.dataset["pickerIntentChoice"]);
  if (!card?.launch) return false;
  // A custom preset can take priority when the city has no canonical start.
  if (hasCustomPresets && card.section === "cities" && card.launch.template !== "society-" + card.choiceId) return false;
  if (!frame.hasAttribute("data-picker-launch-pending")) {
    frame.setAttribute("data-picker-launch-pending", "");
    launch(card.launch.name, card.kind, "", card.launch.template, undefined, () => {
      frame.removeAttribute("data-picker-launch-pending");
      delete frame.dataset["pickerIntent"];
      delete frame.dataset["pickerIntentChoice"];
      const button = frame.querySelector<HTMLButtonElement>('[data-picker-launch][aria-busy="true"]');
      if (button) {
        button.disabled = false;
        button.removeAttribute("aria-busy");
        button.textContent = "Start " + card.shortName;
      }
    });
  }
  return true;
}

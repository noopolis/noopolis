import { beforeEach, expect, test, vi } from "vitest";
import { launchPublishedCard, projectLauncher } from "./project-launch.ts";

const { readCardData, clearOpeningEditor, showOpeningEditor } = vi.hoisted(() => ({
  readCardData: vi.fn(),
  clearOpeningEditor: vi.fn(),
  showOpeningEditor: vi.fn(),
}));
vi.mock("./picker-boot.ts", () => ({ readCardData }));
vi.mock("./picker-opening.ts", () => ({ clearOpeningEditor, showOpeningEditor }));

const choice = "template:society-amsterdam";
beforeEach(() => {
  vi.clearAllMocks();
  readCardData.mockReturnValue([{ choiceId: choice, kind: "society", shortName: "Amsterdam", layout: "amsterdam",
    launch: { name: "Amsterdam", template: "society-amsterdam" } }]);
});

function picker(intent: string, key = choice) {
  const button = { disabled: true, textContent: "Opening Amsterdam…", removeAttribute: vi.fn() };
  const attributes = new Set<string>();
  const frame: Parameters<typeof launchPublishedCard>[0] = {
    dataset: { pickerIntent: intent, pickerIntentChoice: key },
    hasAttribute: (name: string) => attributes.has(name),
    setAttribute: (name: string) => attributes.add(name),
    removeAttribute: (name: string) => attributes.delete(name),
    querySelector: vi.fn().mockReturnValue(button),
  };
  return { frame, button };
}

test("a published start uses the shared launcher once, even when the picker render repeats", async () => {
  const save = vi.fn(async () => {});
  const launch = projectLauncher(save, vi.fn());
  const { frame } = picker("launch");
  expect(launchPublishedCard(frame, launch)).toBe(true);
  expect(launchPublishedCard(frame, launch)).toBe(true);
  launch("Amsterdam", "society", "", "society-amsterdam");
  expect(save).toHaveBeenCalledExactlyOnceWith("Amsterdam", "society", "", "society-amsterdam", undefined);
});

test("Options and unsupported choices stay with the interactive picker", () => {
  const launch = vi.fn();
  expect(launchPublishedCard(picker("options").frame, launch)).toBe(false);
  expect(launchPublishedCard(picker("launch", "empty-town").frame, launch)).toBe(false);
  expect(launch).not.toHaveBeenCalled();
});

test("a failed published start restores the button and shares the normal error report", async () => {
  const error = Error("Could not start this project.");
  const fail = vi.fn(async () => { throw error; });
  const report = vi.fn(), launch = projectLauncher(fail, report);
  const { frame, button } = picker("launch");
  launchPublishedCard(frame, launch);
  await vi.waitFor(() => expect(report).toHaveBeenCalledExactlyOnceWith(error));
  expect(frame.dataset["pickerIntent"]).toBeUndefined();
  expect(button.disabled).toBe(false);
  expect(button.textContent).toBe("Start Amsterdam");
  expect(clearOpeningEditor).toHaveBeenCalledOnce();
  launch("Amsterdam", "society", "", "society-amsterdam");
  await vi.waitFor(() => expect(report).toHaveBeenNthCalledWith(2, error));
});

test("a custom preset can change a city's noncanonical default", () => {
  const launch = vi.fn();
  const city = { choiceId: "city", kind: "society", section: "cities", launch: { name: "City", template: "society-city-sample" } };
  readCardData.mockReturnValue([city]);
  expect(launchPublishedCard(picker("launch", "city").frame, launch, true)).toBe(false);
  expect(launch).not.toHaveBeenCalled();
  city.launch.template = "society-city";
  expect(launchPublishedCard(picker("launch", "city").frame, launch, true)).toBe(true);
  expect(launch).toHaveBeenCalledOnce();
});

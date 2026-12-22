import type { Locator, Page } from "playwright-core";

// The add steps as a person uses them, in the sidebar beside a live world: the new group step (type buttons, name,
// purpose, new people, where it goes) and the short new agent step (name, role, look). The group or agent is in the
// project from the start; each helper returns once its step is kept and the sidebar has moved on.

export interface GroupChoice {
  // The type button to press: "Household", "Organization", "Team" (or "Department" inside an organization), "Circle".
  type?: string;
  name?: string;
  people?: number;
  // Text to find a building of the city by; the first match is chosen. Unset leaves it to the city.
  building?: string;
}

/** The sidebar that holds the new group or agent step. */
export const draftPanel = (page: Page): Locator => page.locator("#inspector");

async function keep(page: Page): Promise<void> {
  const foot = draftPanel(page).locator(".draft-foot");
  await foot.locator(".button.ink").click();
  await foot.waitFor({ state: "detached" });
}

/** Sets a stepper (such as "New people") to `count`, one press at a time. */
async function step(panel: Locator, label: string, count: number): Promise<void> {
  const stepper = panel.getByRole("group", { name: label });
  for (let now = Number(await stepper.locator("output").innerText()); now !== count; now += now < count ? 1 : -1)
    await stepper.getByRole("button", { name: (now < count ? "More " : "Fewer ") + label.toLowerCase() }).click();
}

/** Fills the new group step and keeps the group; returns the name it was kept with. */
export async function createGroup(page: Page, choice: GroupChoice = {}): Promise<string> {
  const panel = draftPanel(page);
  await panel.getByRole("radiogroup", { name: "Group type" }).waitFor();
  if (choice.type) await panel.getByRole("radio", { name: new RegExp("^" + choice.type) }).click();
  const name = panel.getByRole("textbox", { name: "Name", exact: true });
  if (choice.name) await name.fill(choice.name);
  if (choice.people !== undefined) await step(panel, "New people", choice.people);
  if (choice.building) {
    await panel.getByRole("searchbox", { name: "Find a building" }).fill(choice.building);
    await panel.locator(".building-list[aria-busy=false] .building-option[data-building]").first().click();
  }
  const created = await name.inputValue();
  await keep(page);
  return created;
}

/** Fills the new agent step and keeps the agent; returns its name. */
export async function createAgent(page: Page, fields: { name?: string; role?: string } = {}): Promise<string> {
  const panel = draftPanel(page);
  if ((await panel.getAttribute("data-v33-flow")) === "resident") {
    const chooseKind = panel.getByRole("button", { name: "Choose kind", exact: true });
    if (await chooseKind.isVisible()) await chooseKind.click();
    const configure = panel.getByRole("button", { name: /^Configure / });
    if (await configure.isVisible()) await configure.click();
  }
  const name = panel.getByRole("textbox", { name: "Name", exact: true });
  await name.waitFor();
  if (fields.name) await name.fill(fields.name);
  if (fields.role !== undefined) {
    const roleLabel = (await panel.getAttribute("data-v33-flow")) === "resident" ? "Job" : "Role";
    await panel.getByRole("textbox", { name: roleLabel, exact: true }).fill(fields.role);
  }
  const created = await name.inputValue();
  const addResident = panel.getByRole("button", { name: "Add resident", exact: true });
  if (await addResident.isVisible()) {
    await addResident.click();
    await addResident.waitFor({ state: "detached" });
  } else {
    await keep(page);
  }
  return created;
}

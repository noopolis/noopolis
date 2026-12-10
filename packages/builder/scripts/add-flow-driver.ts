import type { Locator, Page } from "playwright-core";

// The add forms as a person uses them: the group form (type buttons, name, purpose, people to start with, where it
// goes) and the short new agent form (name, role, look). Each returns once the form has closed.

export interface GroupChoice {
  // The type button to press: "Household", "Organization", "Team" (or "Department" inside an organization), "Circle".
  type?: string;
  name?: string;
  people?: number;
  // Text to find a building of the city by; the first match is chosen. Unset leaves it to the city.
  building?: string;
}

/** The open form dialog. */
export const formDialog = (page: Page): Locator => page.locator("#dialog[open]");

/** Fills the open group form and creates the group; returns the name it was created with. */
export async function createGroup(page: Page, choice: GroupChoice = {}): Promise<string> {
  const form = formDialog(page);
  await form.getByRole("radiogroup", { name: "Group type" }).waitFor();
  if (choice.type) await form.getByRole("radio", { name: new RegExp("^" + choice.type) }).click();
  const name = form.getByRole("textbox", { name: "Name", exact: true });
  if (choice.name) await name.fill(choice.name);
  if (choice.people !== undefined) await form.getByLabel("People to start with").fill(String(choice.people));
  if (choice.building) {
    await form.getByRole("searchbox", { name: "Find a building" }).fill(choice.building);
    await form.locator(".building-list[aria-busy=false] .building-option[data-building]").first().click();
  }
  const created = await name.inputValue();
  await form.getByRole("button", { name: "Create group" }).click();
  await page.locator("#dialog:not([open])").waitFor({ state: "attached" });
  return created;
}

/** Fills the open new agent form and creates the agent; returns its name. */
export async function createAgent(page: Page, fields: { name?: string; role?: string } = {}): Promise<string> {
  const form = formDialog(page);
  const name = form.getByRole("textbox", { name: "Name", exact: true });
  await name.waitFor();
  if (fields.name) await name.fill(fields.name);
  if (fields.role !== undefined) await form.getByRole("textbox", { name: "Role", exact: true }).fill(fields.role);
  const created = await name.inputValue();
  await form.getByRole("button", { name: "Create agent" }).click();
  await page.locator("#dialog:not([open])").waitFor({ state: "attached" });
  return created;
}

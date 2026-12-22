import type { Page } from "playwright-core";

export type PersonSection =
  | "overview" | "live" | "talk" | "phone" | "needs" | "wallet" | "today" | "configure"
  | "about" | "personality" | "routine" | "memories" | "tools" | "relations" | "look" | "memory";

const ROOT_TILE: Partial<Record<PersonSection, { tile: string; view: string }>> = {
  live: { tile: "live", view: "live" },
  talk: { tile: "mind", view: "mind" },
  phone: { tile: "phone", view: "phone" },
  needs: { tile: "needs", view: "needs" },
  wallet: { tile: "wallet", view: "wallet" },
  today: { tile: "today", view: "today" },
};

const CONFIG_TILE: Partial<Record<PersonSection, { tile: string; view: string }>> = {
  about: { tile: "identity", view: "cfg-identity" },
  personality: { tile: "personality", view: "cfg-personality" },
  routine: { tile: "routine", view: "cfg-routine" },
  memories: { tile: "memory", view: "cfg-memory" },
  tools: { tile: "tools", view: "cfg-tools" },
  relations: { tile: "relationships", view: "cfg-relationships" },
  look: { tile: "appearance", view: "cfg-appearance" },
  memory: { tile: "model", view: "cfg-model" },
};

/** Navigates the V33 Person sheet inside #inspector to any root tile or Configure sub-sheet. */
export async function openPersonSection(page: Page, section: PersonSection): Promise<void> {
  const inspector = page.locator("#inspector");
  await inspector.waitFor();
  const sheet = await inspector.getAttribute("data-v33-sheet");
  if (sheet !== "person") {
    const legacy = inspector.locator(`button[data-action='tab'][data-id='${section}']`);
    if (await legacy.count()) {
      await legacy.first().dispatchEvent("click");
      return;
    }
  }
  const targetView = section === "overview" ? "overview"
    : section === "configure" ? "configure"
      : ROOT_TILE[section]?.view ?? CONFIG_TILE[section]?.view;
  if (targetView && (await inspector.getAttribute("data-v33-view")) === targetView) return;

  const isConfig = section === "configure" || Boolean(CONFIG_TILE[section]);
  for (let i = 0; i < 3; i++) {
    const view = await inspector.getAttribute("data-v33-view");
    if (view === targetView) return;
    if (isConfig && view === "configure") break;
    if (view === "overview") break;
    const back = inspector.locator(".v33-sheet-back");
    if (!(await back.isVisible())) break;
    await back.click();
  }

  if (section === "overview") return;
  const root = ROOT_TILE[section];
  if (root) {
    await inspector.locator(`[data-v33-tile="${root.tile}"]`).click();
    await page.locator(`#inspector[data-v33-view="${root.view}"]`).waitFor();
    return;
  }
  if ((await inspector.getAttribute("data-v33-view")) !== "configure") {
    await inspector.locator('[data-v33-person-nav="configure"]').click();
    await page.locator('#inspector[data-v33-view="configure"]').waitFor();
  }
  if (section === "configure") return;
  const cfg = CONFIG_TILE[section];
  if (cfg) {
    await inspector.locator(`[data-v33-config-tile="${cfg.tile}"]`).click();
    await page.locator(`#inspector[data-v33-view="${cfg.view}"]`).waitFor();
  }
}

/** Opens a section tab on a V33 Place sheet (via Settings) or legacy group inspector. */
export async function openPlaceTab(page: Page, tabLabel: string): Promise<void> {
  const inspector = page.locator("#inspector");
  await inspector.waitFor();
  const settings = inspector.locator('[data-v33-place-nav="settings"]');
  if (await settings.isVisible()) await settings.click();
  const section = inspector.getByRole("tab", { name: tabLabel, exact: true });
  if (await section.isVisible()) {
    await section.click();
    return;
  }
  await inspector.getByRole("button", { name: "More inspector sections" }).click();
  await page.getByRole("menuitem", { name: tabLabel, exact: true }).click();
}

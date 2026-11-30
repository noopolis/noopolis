import type { Page } from "playwright-core";
import { STORAGE, type Workspace } from "@noopolis/model";

// Opens `url` with `workspace` saved in the browser, as if the user had saved it earlier. The seed runs once:
// an init script left in place runs again on every reload and in-app navigation, and one guarded by
// `if (!localStorage.getItem(key))` sometimes reads nothing that early in a reloaded document and puts the
// seed back over what the test just saved.
export async function openWithWorkspace(page: Page, url: string, workspace: Workspace,
  session: Record<string, string> = {}): Promise<void> {
  const seed = await page.addInitScript(({ key, value, session }) => {
    localStorage.setItem(key, value);
    for (const [name, saved] of Object.entries(session)) sessionStorage.setItem(name, saved);
  }, { key: STORAGE, value: JSON.stringify(workspace), session });
  try { await page.goto(url); }
  finally { await seed.dispose(); }
}

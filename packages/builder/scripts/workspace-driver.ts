import type { Page } from "playwright-core";
import { STORAGE, type Workspace } from "@noopolis/model";

// Opens `url` with `workspace` saved in the browser, as if the user had saved it earlier. The seed runs once:
// an init script left in place runs again on every reload and in-app navigation, and one guarded by
// `if (!localStorage.getItem(key))` sometimes reads nothing that early in a reloaded document and puts the
// seed back over what the test just saved.
export async function openWithWorkspace(page: Page, url: string, workspace: Workspace,
  session: Record<string, string> = {}, local: Record<string, string> = {}): Promise<void> {
  const seed = await page.addInitScript(({ key, value, session, local }) => {
    localStorage.setItem(key, value);
    for (const [name, saved] of Object.entries(local)) localStorage.setItem(name, saved);
    for (const [name, saved] of Object.entries(session)) sessionStorage.setItem(name, saved);
  }, { key: STORAGE, value: JSON.stringify(workspace), session, local });
  try { await page.goto(url); }
  finally { await seed.dispose(); }
}

/** Settings > General with technical details on: tick fields, engine and file names, export runtimes. */
export const technicalDetails: Record<string, string> = { "noopolis.preferences.v1": JSON.stringify({ showTechnical: true }) };

/** Settings > Providers as the mind tests use it: the scripted test model, and a hosted key that must never leak. */
export const testProviders = (key = ""): Record<string, string> => ({
  "noopolis-providers": JSON.stringify({
    memorySearch: "",
    providers: [
      { id: "faux", type: "test", label: "Scripted test model", models: [{ id: "faux-1", kind: "chat" }] },
      ...key ? [{ id: "openai", type: "hosted", label: "OpenAI", key, models: [] }] : [],
    ],
  }),
});

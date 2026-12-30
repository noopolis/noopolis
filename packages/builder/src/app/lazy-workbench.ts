// The Library, the project pages and the action handlers load on demand: they bring the catalog, the cities and
// the street layout, which the Projects and About pages never need.
import { choosingStart } from "../workbench/home/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";

export type Workbench = typeof import("./workbench.ts");
let loaded: Workbench | undefined;
let loading: Promise<Workbench> | undefined;

export const loadedWorkbench = (): Workbench | undefined => loaded;
export const loadWorkbench = (): Promise<Workbench> =>
  (loading ??= import("./workbench.ts").then((module) => (loaded = module), (error: unknown) => {
    loading = undefined;
    throw error;
  }));
// The pages drawn without the workbench chunk.
export const browsingPage = (page: string): boolean => page === "home" || page === "about";
// Whether a page as it stands needs the chunk: any other page, or the Projects page with its chooser open.
export const needsWorkbench = (ui: ViewState): boolean => !browsingPage(ui.page) || (ui.page === "home" && choosingStart(ui));

// The saved worlds a link may read its sender from. The app provides them at boot; kept apart from the link store so
// the shell carries no simulation code.
import type { Society } from "@noopolis/model";

let saved: () => readonly Society[] = () => [];
/** The app hands the link store the workspace's saved worlds. */
export const provideLinkWorlds = (list: () => readonly Society[]): void => { saved = list; };
export const linkWorlds = (): readonly Society[] => saved();

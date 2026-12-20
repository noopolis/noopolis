// Where this browser keeps a project's What if data: its saved moments and each place's unfinished setup. Removing a
// project forgets all of it and nothing of any other project.

export const WHATIF_MOMENTS = "noopolis.whatif.moments.v1.";
export const WHATIF_DRAFTS = "noopolis.whatif.draft.v1.";

/** The key a place's unfinished What if setup is kept under. */
export const whatifDraftKey = (projectId: string, place: string): string => WHATIF_DRAFTS + projectId + "/" + place;

/** Forgets a project's saved moments and setups; returns how many entries went. A store that cannot be read keeps all. */
export function forgetWhatIf(projectId: string, store: Pick<Storage, "length" | "key" | "removeItem"> = localStorage): number {
  const gone: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key === WHATIF_MOMENTS + projectId || key?.startsWith(WHATIF_DRAFTS + projectId + "/")) gone.push(key);
  }
  for (const key of gone) store.removeItem(key);
  return gone.length;
}

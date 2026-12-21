// Edits one agent of the open project in place, for the inspector's agent tabs.
import type { Person } from "@noopolis/model";
import { editProject } from "../shared/index.ts";

export function editAgent(id: string, change: (person: Person) => void): void {
  editProject((draft) => {
    const person = draft.people.find((p) => p.id === id);
    if (!person) throw Error("This agent is no longer in the project.");
    change(person);
    return undefined;
  });
}

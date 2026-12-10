// The short form a new agent starts from: a name fitting the city (a household's family name when it joins one), a
// role fitting the group it joins and how it looks in the world. Everything else is set in its profile tabs, which
// open as soon as it is created.
import * as React from "react";
import {
  bodyLookIdSchema, isSimulation, sceneLayout, suggestCallSign, suggestMemberName, suggestRole, uid, type BodyLookId, type Person, type Society, type Team,
} from "@noopolis/model";
import { robotFaces } from "@noopolis/ui";
import { Field } from "@noopolis/ui/react";
import { BodyLookPicker, ModelPortrait, modal, requiredName, textValue } from "../shared/index.ts";

function LookField(): React.JSX.Element {
  const [look, setLook] = React.useState<BodyLookId | undefined>(undefined);
  return <label className="field agent-look"><span>Look</span>
    <input type="hidden" name="bodyLook" value={look ?? ""} />
    <span className="agent-look-row">
      {look && <ModelPortrait art={{ kind: "look", look }} />}
      <BodyLookPicker value={look} onChange={setLook} />
    </span>
    <small className="form-note">World mix lets the city pick a look that fits.</small>
  </label>;
}

/** The people a new group starts with, named to fit the city (a household's family name) and its type. */
export function startingPeople(s: Society, group: Team, count: number): Person[] {
  const taken = s.people.map((p) => p.name), people: Person[] = [];
  for (let i = 0; i < count; i++) {
    const name = suggestMemberName([...taken, ...people.map((p) => p.name)], group.groupType === "Household" ? group.name : undefined, sceneLayout(s));
    people.push({ id: uid(name), name, role: suggestRole(group.groupType), portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [],
      teamIds: [group.id], ...(group.groupType === "Household" && i >= 2 ? { householdRole: "child" } : {}) });
  }
  return people;
}

/** Opens the new agent form for an agent joining `group` (none: the project itself); `onCreate` adds it. */
export function agentForm(s: Society, group: Team | undefined, onCreate: (person: Person) => void): void {
  const taken = s.people.map((p) => p.name);
  const world = isSimulation(s);
  const name = world || !robotFaces
    ? suggestMemberName(taken, group?.groupType === "Household" ? group.name : undefined, sceneLayout(s))
    : suggestCallSign(taken);
  modal(
    "New agent",
    <>
      {group && <p className="form-note">Joins <b>{group.name}</b>.</p>}
      <Field title="Name" name="name" value={name} required />
      <Field title="Role" name="role" value={suggestRole(group?.groupType)} placeholder="Baker, student, lead editor…" />
      {world && <LookField />}
    </>,
    "Create agent",
    (f) => {
      const named = requiredName(f), look = bodyLookIdSchema.safeParse(textValue(f, "bodyLook"));
      onCreate({
        id: uid(named), name: named, role: textValue(f, "role"), portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [],
        teamIds: group ? [group.id] : s.rootGroupId ? [s.rootGroupId] : [],
        ...(look.success ? { bodyLook: look.data } : {}),
      });
    },
    null,
    "agent-form",
  );
}

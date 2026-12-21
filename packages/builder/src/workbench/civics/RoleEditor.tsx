// The role catalog: each role's name, rank, reporting line, permissions and costume, and which agents hold it.
import * as React from "react";
import {
  characterRoleIds, civicIdFrom, civicPermissions, civicRoles, permissionLabels, saveCivics, startingCivics,
  type CivicPermission, type CivicRole, type Society,
} from "@noopolis/model";
import type { Box } from "./controls.tsx";
import { Checks, NumberField, Pick, Text } from "./controls.tsx";

interface Draft { roles: CivicRole[]; holders: Record<string, string> }

const dressNames: Readonly<Record<string, string>> = { civilian: "Civilian clothes", police: "Police uniform", government: "Official dress", judge: "Judge's robe" };
const permissionChoices = civicPermissions.map((p) => [p, permissionLabels[p]] as const);

function RoleRows({ project, draft }: { project: Society; draft: Box<Draft> }): React.JSX.Element {
  const [state, setState] = React.useState(draft.current);
  const [filter, setFilter] = React.useState("");
  const update = (next: Draft) => { draft.current = next; setState(next); };
  const setRole = (index: number, patch: Partial<CivicRole>) =>
    update({ ...state, roles: state.roles.map((role, i) => (i === index ? { ...role, ...patch } : role)) });
  const add = () => {
    const id = civicIdFrom("New role", state.roles.map((r) => r.id));
    update({ ...state, roles: [...state.roles, { id, name: "New role", rank: 5, reportsTo: null, dress: "civilian", permissions: ["read"] }] });
  };
  const remove = (index: number) => {
    const gone = state.roles[index]?.id;
    const holders = Object.fromEntries(Object.entries(state.holders).filter(([, role]) => role !== gone));
    update({ roles: state.roles.filter((_, i) => i !== index).map((r) => (r.reportsTo === gone ? { ...r, reportsTo: null } : r)), holders });
  };
  const roleChoices = state.roles.map((r) => [r.id, r.name] as const);
  const shown = project.people.filter((p) => !filter || (p.name + " " + p.role).toLowerCase().includes(filter.toLowerCase()));
  return <>
    <p className="civic-hint">Rank 1 is the highest. A role reports to a role of higher rank. This becomes the org chart the agents read.</p>
    <ol className="civic-roles" aria-label="Role catalog">
      {state.roles.map((role, index) => <li key={index} className="civic-role" aria-label={"Role " + role.name}>
        <div className="civic-role-head">
          <Text title="Role name" value={role.name} maxLength={60} onChange={(name) => setRole(index, { name })} />
          <NumberField title="Rank" value={role.rank} min={1} max={99} onChange={(rank) => setRole(index, { rank })} />
          <button type="button" className="button quiet" aria-label={"Remove role " + role.name} onClick={() => remove(index)}>Remove</button>
        </div>
        <div className="civic-role-line">
          <Pick title="Reports to" value={role.reportsTo ?? ""} onChange={(id) => setRole(index, { reportsTo: id || null })}
            choices={[["", "No one"], ...roleChoices.filter(([id]) => id !== role.id)]} />
          <Pick title="Dressed as" value={role.dress} onChange={(dress) => setRole(index, { dress: characterRoleIds.find((d) => d === dress) ?? "civilian" })}
            choices={characterRoleIds.map((d) => [d, dressNames[d] ?? d] as const)} />
        </div>
        <Checks legend="Permissions" values={role.permissions} choices={permissionChoices}
          onChange={(values) => setRole(index, { permissions: civicPermissions.filter((p): p is CivicPermission => values.includes(p)) })} />
      </li>)}
    </ol>
    <button type="button" className="button outline" onClick={add}>Add a custom role</button>
    <section className="civic-holders" aria-label="Role holders">
      <h3>Who holds each role</h3>
      {project.people.length > 12 && <Text title="Find agents" value={filter} onChange={setFilter} placeholder="Name or job" />}
      <ul>{shown.map((person) => <li key={person.id}>
        <Pick title={"Role of " + person.name} value={state.holders[person.id] ?? ""} choices={[["", "No role"], ...roleChoices]}
          onChange={(role) => update({ ...state, holders: { ...state.holders, [person.id]: role } })} />
      </li>)}</ul>
    </section>
  </>;
}

/** The role catalog and who holds each role, saved together; a save validates the whole project before it changes. */
export function RoleEditor({ project, apply }: { project: Society; apply(change: () => void): void }): React.JSX.Element {
  const draft = React.useRef<Draft>({
    roles: structuredClone([...civicRoles(project)]),
    holders: Object.fromEntries(project.people.flatMap((p) => (p.civicRole ? [[p.id, p.civicRole]] : []))),
  });
  const save = () => apply(() => {
    const civics = project.civics ?? startingCivics(project);
    const { roles, holders } = draft.current;
    const ids = new Map<string, string>();
    const named = roles.map((role) => {
      const id = role.name.trim() && /^new-role/u.test(role.id) ? civicIdFrom(role.name, [...ids.values(), ...roles.map((r) => r.id).filter((r) => r !== role.id)]) : role.id;
      ids.set(role.id, id);
      return { ...role, id, name: role.name.trim() };
    }).map((role) => ({ ...role, reportsTo: role.reportsTo === null ? null : ids.get(role.reportsTo) ?? role.reportsTo }));
    saveCivics(project, { ...civics, roles: named },
      Object.fromEntries(Object.entries(holders).map(([person, role]) => [person, role ? ids.get(role) ?? role : undefined])));
  });
  return <div className="civic-roles-editor">
    <RoleRows project={project} draft={draft} />
    <button type="button" className="button ink" onClick={save}>Save roles</button>
  </div>;
}

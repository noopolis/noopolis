// Who governs and where: the town hall the government meets in, its mayor and its council, picked from the people
// already in the city. Each pick saves at once; the canvas then shows them inside the hall.
import * as React from "react";
import { governmentPlaceKinds, seatGovernment, type Society } from "@noopolis/model";
import { Pick } from "./controls.tsx";

export interface SeatEditorProps { project: Society; apply(change: () => void): void }

const MAYOR = "mayor", COUNCIL = "legislator";

export function SeatEditor({ project, apply }: SeatEditorProps): React.JSX.Element {
  const halls = project.teams.filter((team) => governmentPlaceKinds.includes(team.buildingUse ?? ""));
  const government = project.civics?.government;
  const seat = government?.seat ?? halls[0]?.id ?? "";
  const mayor = project.people.find((person) => person.civicRole === MAYOR);
  const council = project.people.filter((person) => person.civicRole === COUNCIL);
  const [name, setName] = React.useState(government?.name ?? project.name + " Council");
  const people = [...project.people].sort((a, b) => a.name.localeCompare(b.name));
  const label = (id: string) => { const p = project.people.find((person) => person.id === id); return p ? p.name + (p.role ? " · " + p.role : "") : id; };
  const seatWith = (change: { mayor?: string | undefined; council?: string[]; seat?: string }) => apply(() => seatGovernment(project, {
    seat: change.seat ?? seat, name, mayor: "mayor" in change ? change.mayor : mayor?.id, council: change.council ?? council.map((p) => p.id),
  }));
  const hall = project.teams.find((team) => team.id === seat);
  if (!halls.length) return <section className="civic-panel-section" aria-label="Town hall">
    <h3>Town hall</h3>
    <p className="civic-hint">This city has no town hall yet. Add one from Add to sim, under Places: City hall.</p>
    <button type="button" className="button outline" data-action="shelf">Open Add to sim</button>
  </section>;
  return <section className="civic-panel-section" aria-label="Town hall">
    <h3>Town hall</h3>
    <Pick title="The government meets in" value={seat} choices={halls.map((team) => [team.id, team.name] as const)} onChange={(next) => seatWith({ seat: next })} />
    <label className="field"><span>Government name</span>
      <input aria-label="Government name" value={name} maxLength={80} onChange={(e) => setName(e.currentTarget.value)}
        onBlur={() => government && name.trim() && name !== government.name && seatWith({})} />
    </label>
    <Pick title="Mayor" value={mayor?.id ?? ""} onChange={(id) => seatWith({ mayor: id || undefined, council: council.map((p) => p.id).filter((p) => p !== id) })}
      choices={[["", "No mayor yet"], ...people.map((p) => [p.id, label(p.id)] as const)]} />
    <fieldset className="civic-council"><legend>Council</legend>
      {council.length ? <ul aria-label="Council members">{council.map((member) => <li key={member.id}>
        <span>{label(member.id)}</span>
        <button type="button" className="button quiet" aria-label={"Remove " + member.name + " from the council"}
          onClick={() => seatWith({ council: council.map((p) => p.id).filter((id) => id !== member.id) })}>Remove</button>
      </li>)}</ul> : <p className="civic-hint">No council members yet.</p>}
      <Pick title="Add to the council" value="" onChange={(id) => id && seatWith({ council: [...council.map((p) => p.id), id], ...(id === mayor?.id ? { mayor: undefined } : {}) })}
        choices={[["", "Choose someone from the city"], ...people.filter((p) => p.civicRole !== COUNCIL).map((p) => [p.id, label(p.id)] as const)]} />
    </fieldset>
    {government && hall && <p className="civic-hint" aria-live="polite">{[mayor && mayor.name + " is mayor", council.length && council.length + " on the council"]
      .filter(Boolean).join(", ") || "Nobody seated yet"}, at {hall.name}.</p>}
  </section>;
}

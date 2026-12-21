// The Agents page: every agent in the open project, filtered by name or role.
import * as React from "react";
import { entity, personTitle, tone, type Society } from "@noopolis/model";
import { count } from "@noopolis/ui";
import { Action, Icon, PresetCard } from "@noopolis/ui/react";
import { Portrait, type ViewState } from "../shared/index.ts";

export function Agents({ project, ui }: { project: Society; ui: ViewState }): React.JSX.Element {
  const [query, setQuery] = React.useState(ui.query ?? "");
  const roster = project.people.filter((p) =>
    (p.name + " " + p.role).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section className="directory">
      <header>
        <div>
          <h1>Agents</h1>
          <p>
            {count(project.people.length, "agent")} in {project.name}
          </p>
        </div>
        <Action
          action="new-person"
          label="Add agent"
          icon="plus"
          className="button coral-action"
          id={project.id}
        />
      </header>
      <label className="search-box">
        <Icon name="search" />
        <input
          id="people-query"
          aria-label="Find an agent or role"
          placeholder="Find an agent or role"
          value={query}
          onChange={(event) => {
            ui.query = event.target.value;
            setQuery(event.target.value);
          }}
        />
      </label>
      <div className="people-grid">
        {roster.map((p) => (
          <PresetCard
            key={p.id}
            as="button"
            className={"directory-card" + (p.id === ui.selected ? " is-selected" : "")}
            dataAction="select"
            dataId={p.id}
            cover={<span className={"avatar " + tone(project, p)}><Portrait agent={p} society={project} /></span>}
            title={p.name}
            description={personTitle(project, p) || "Agent"}
            meta={p.teamIds.map((id) => entity(project, id)?.name).join(" · ")}
          />
        ))}
        {!roster.length && <p>No matching agents.</p>}
      </div>
    </section>
  );
}

// The Agents page: every agent in the open project, filtered by name or role.
import * as React from "react";
import { entity, tone, type Society } from "@noopolis/model";
import { count } from "../../ui/index.ts";
import { Action, Icon } from "../../ui/components.ts";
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
          <button
            type="button"
            key={p.id}
            className={"directory-card" + (p.id === ui.selected ? " is-selected" : "")}
            data-action="select"
            data-id={p.id}
          >
            <span className={"avatar " + tone(project, p)}>
              <Portrait agent={p} />
            </span>
            <b>{p.name}</b>
            <span>{p.role || "Agent"}</span>
            <small>{p.teamIds.map((id) => entity(project, id)?.name).join(" · ")}</small>
          </button>
        ))}
        {!roster.length && <p>No matching agents.</p>}
      </div>
    </section>
  );
}

// The Tools tab: installed and inherited toolsets, the group tools an agent exports, and per-tool switches.
import * as React from "react";
import { availableConnections, entity, scopes, type GitResource, type GraphNode, type Person, type Society, type Toolset } from "@noopolis/model";
import { Action, SelectField, type Choices } from "../../ui/components.ts";
import { Kicker } from "../shared/index.ts";

const isPerson = (n: GraphNode): n is Person => "teamIds" in n;
const disabledTools = (n: GraphNode): Record<string, string[]> => (isPerson(n) && n.disabledTools) || {};

// Switches a tool of a server on or off for an agent. "*" stands for every tool of a server without a list.
export function changeAccess(s: Society, n: Person, server: string, key: string, enabled: boolean): void {
  const map = { ...n.disabledTools };
  const off = new Set(Object.hasOwn(map, server) ? map[server] : []);
  if (enabled && key !== "*" && off.delete("*")) {
    const available = availableConnections(s, n).find((c) => c.name === server);
    for (const name of available?.tools || []) off.add(name);
  }
  if (enabled) off.delete(key);
  else off.add(key);
  if (off.size) map[server] = [...off];
  else delete map[server];
  n.disabledTools = map;
}

// The page renders panes again after each change; a switch shows the saved state, as freshly built markup did.
function Saved({ value, ...input }: { value: string; checked: boolean; "data-access": string }): React.JSX.Element {
  const box = React.useRef<HTMLInputElement>(null);
  React.useLayoutEffect(() => {
    if (box.current) box.current.checked = input.checked;
  });
  return <input ref={box} type="checkbox" data-access={input["data-access"]} value={value} defaultChecked={input.checked} />;
}

function toolContext(s: Society, n: Person): Choices {
  return [["", "All memberships"], ["@none", "No group tools"], ...n.teamIds.map((id): [string, string] => [id, entity(s, id)?.name ?? id])];
}

export function ToolsPanel({ s, n }: { s: Society; n: GraphNode }): React.JSX.Element {
  const section = React.useRef<HTMLElement>(null);
  const context = isPerson(n) ? n.toolContext || "" : "";
  React.useLayoutEffect(() => {
    const select = section.current?.querySelector('select[name="toolContext"]');
    if (select instanceof HTMLSelectElement) select.value = context;
  });
  const own = n.toolsets || [];
  const inherited = scopes(s, n).filter((t) => t !== n && t.toolsets?.length);
  const available = availableConnections(s, n);
  const enabled = (server: string, key: string): boolean => {
    const off = Object.hasOwn(disabledTools(n), server) ? disabledTools(n)[server] ?? [] : [];
    return !off.includes("*") && !off.includes(key);
  };
  const row = (a: Toolset, scope: GraphNode): React.JSX.Element => (
    <div key={scope.id + "/" + a.id} className="access-row">
      <span>{a.name}<small>{scope === n ? "Installed here" : "Inherited from " + scope.name}</small></span>
      {scope === n && <Action action="detach-asset" label={"Remove " + a.name} icon="x" id={a.id} only canvas />}
    </div>
  );
  const hint = n === s ? "Every agent in this project inherits tools installed here."
    : isPerson(n) ? "Personal and society tools apply across memberships." : "Members of this group and its subgroups inherit these tools.";
  const ownRepos = n.resources || [];
  const inheritedRepos = scopes(s, n).filter((t) => t !== n && t.resources?.length);
  const repoRow = (repo: GitResource, scope: GraphNode): React.JSX.Element => (
    <div key={scope.id + "/repo/" + repo.id} className="access-row repo-row">
      <span>
        <strong>{repo.name}</strong>
        <small>
          {repo.mode === "readonly" ? "Read-only" : "Writable"} · {repo.sharing === "per_agent" ? "Per agent" : "Team"}
          {repo.harness?.mcpTool ? " · MCP tool" : ""}
          {scope !== n ? " · From " + scope.name : ""}
        </small>
      </span>
      {scope === n && (
        <div className="repo-row-actions">
          <Action action="edit-repo" label={"Edit " + repo.name} icon="edit" id={repo.id} only />
          <Action action="detach-repo" label={"Remove " + repo.name} icon="x" id={repo.id} only />
        </div>
      )}
    </div>
  );
  return (
    <>
      <section ref={section}>
        <Kicker>Tool access</Kicker>
        <p>{hint}</p>
        {isPerson(n) && n.teamIds.length > 0 && (
          <SelectField title="Group tools for export" name="toolContext" choices={toolContext(s, n)} value={context} />
        )}
        {own.map((a) => row(a, n))}
        {inherited.map((g) => (g.toolsets || []).map((a) => row(a, g)))}
        {!own.length && !inherited.length && !available.length && <p>No tools connected yet.</p>}
        <Action action="choose-asset" label="Connect from Library" icon="plus" className="button outline" id={n.id} canvas />
      </section>
      <section className="repo-section">
        <Kicker>Git repositories</Kicker>
        <p>{isPerson(n) ? "Repositories inherited from this agent’s society or teams." : "Attach a git repository and harness contract that members inherit on export."}</p>
        {ownRepos.map((r) => repoRow(r, n))}
        {inheritedRepos.map((g) => (g.resources || []).map((r) => repoRow(r, g)))}
        {!ownRepos.length && !inheritedRepos.length && <p>No repositories attached yet.</p>}
        {!isPerson(n) && (
          <Action action="attach-repo" label="Attach repository" icon="plus" className="button outline" id={n.id} />
        )}
      </section>
      {isPerson(n) && available.map((c) => (
        <fieldset key={c.name} className="tool-list">
          <legend>{c.name}</legend>
          {(c.tools || ["*"]).map((t) => (
            <label key={t} className="choice">
              <Saved data-access={c.name} value={t} checked={enabled(c.name, t)} />
              {t === "*" ? "All server tools" : t}
            </label>
          ))}
        </fieldset>
      ))}
    </>
  );
}

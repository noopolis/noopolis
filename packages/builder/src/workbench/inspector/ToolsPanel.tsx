// The Tools tab (an agent's Look tab): a place's bundles or an agent's things, and the tools an imported
// project brings for local runs (installed and inherited toolsets, per-tool switches).
import * as React from "react";
import { availableConnections, entity, scopes, type GraphNode, type Person, type Society, type Toolset } from "@noopolis/model";
import { Action, Card, type Choices, Note, Row, Section } from "@noopolis/ui/react";
import { BundlesPanel } from "./BundlesPanel.tsx";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";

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

export function ToolsPanel({ s, n, data }: { s: Society; n: GraphNode; data: LibraryWorkspace }): React.JSX.Element {
  const section = React.useRef<HTMLDivElement>(null);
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
    <Row key={scope.id + "/" + a.id} label={a.name} hint={scope === n ? "Installed here" : "Inherited from " + scope.name}>
      {scope === n && <Action action="detach-asset" label={"Remove " + a.name} icon="x" id={a.id} only canvas />}
    </Row>
  );
  const person = isPerson(n) ? n : null;
  return (
    <>
      <BundlesPanel s={s} n={n} data={data} />
      {(own.length > 0 || inherited.length > 0 || available.length > 0) && (
        <div ref={section} className="ds-stack">
          <Section title="Local-run tools">
            <Note>Tools from an imported project. They run when the project is downloaded and run locally.</Note>
            <Card>
              {person && person.teamIds.length > 0 && (
                <Row label="Group tools" htmlFor="tool-context">
                  <select id="tool-context" className="ds-inline" aria-label="Group tools for export" name="toolContext" defaultValue={context}>
                    {toolContext(s, person).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </Row>
              )}
              {own.map((a) => row(a, n))}
              {inherited.map((g) => (g.toolsets || []).map((a) => row(a, g)))}
            </Card>
          </Section>
        </div>
      )}
      {person && available.map((c) => (
        <Section key={c.name} title={c.name}>
          <Card>
            {(c.tools || ["*"]).map((t) => (
              <label key={t} className="ui-switch-row">
                <span className="ui-switch-copy"><span className="ui-switch-label">{t === "*" ? "All server tools" : t}</span></span>
                <Saved data-access={c.name} value={t} checked={enabled(c.name, t)} />
              </label>
            ))}
          </Card>
        </Section>
      ))}
    </>
  );
}

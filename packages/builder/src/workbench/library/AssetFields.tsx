// The fields of the Library item form: a server connection, a voice or memory preset, or a toolset or bundle.
import * as React from "react";
import type { ConnectionInput, LibraryAsset } from "@noopolis/model";
import { Choice, Field, SelectField, type Choices } from "../../ui/components.ts";

type Server = ConnectionInput;
export type AssetDraft = LibraryAsset;
export interface AssetCandidate { id: string; name: string; server?: Server | undefined }

export interface AssetFieldsProps {
  kind: string;
  entry: AssetDraft | undefined;
  server: Server | undefined;
  candidates: AssetCandidate[];
  // A voice or memory preset.
  profile: boolean;
  // A saved bundle that keeps its original server list.
  legacy: boolean;
}

const transports: Choices = [["streamable_http", "HTTP"], ["sse", "Server-sent events"], ["stdio", "Standard input and output"]];

function ServerFields({ server }: { server: Server | undefined }): React.JSX.Element {
  const [transport, setTransport] = React.useState(server?.transport || "streamable_http");
  return (
    <>
      <Field title="Connection name" name="server" value={server?.name} required />
      <SelectField title="Transport" name="transport" choices={transports} value={transport}
        onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setTransport(event.currentTarget.value)} />
      <div data-endpoint="" hidden={transport === "stdio"}>
        <Field title="Endpoint URL" name="url" value={server?.url} />
      </div>
      <div data-command="" hidden={transport !== "stdio"}>
        <Field title="Command" name="command" value={server?.command} />
        <Field title="Arguments, one per line" name="args" value={server?.args?.join("\n")} area />
      </div>
      <Field title="Available tools, one per line" name="tools" value={server?.tools?.join("\n")} area rows={4} />
    </>
  );
}

function Components({ kind, entry, candidates }: Pick<AssetFieldsProps, "kind" | "entry" | "candidates">): React.JSX.Element {
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set(entry?.members?.map((m) => m.id) || []));
  function toggle(id: string, checked: boolean): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  return (
    <fieldset>
      <legend>{kind === "bundle" ? "Included toolsets" : "Included servers and tools"}</legend>
      {candidates.map((a) => {
        const m = entry?.members?.find((member) => member.id === a.id);
        const on = selected.has(a.id);
        return (
          <div key={a.id} className="component-choice">
            <Choice name="member" value={a.id} checked={on} onChange={(e) => toggle(a.id, e.currentTarget.checked)}>{a.name}</Choice>
            {kind === "toolset" && on && (a.server?.tools || []).map((t) => (
              <Choice key={t} className="choice subchoice" name={"tools-" + a.id} value={t} defaultChecked={!m?.tools || m.tools.includes(t)}>{t}</Choice>
            ))}
          </div>
        );
      })}
    </fieldset>
  );
}

export function AssetFields({ kind, entry, server, candidates, profile, legacy }: AssetFieldsProps): React.JSX.Element {
  const body = kind === "server" ? <ServerFields server={server} />
    : profile ? <Field title={kind === "personality" ? "Voice instructions" : "Memory document"} name="text" value={entry?.text} area rows={8} />
      : <Components kind={kind} entry={entry} candidates={candidates} />;
  return (
    <>
      <Field title="Name" name="name" value={entry?.name} required />
      <Field title="Description" name="description" value={entry?.description} />
      {!profile && <Field title="Usage notes (Markdown)" name="notes" value={entry?.notes} area />}
      {legacy ? <p>This saved bundle keeps its original server list.</p> : body}
    </>
  );
}

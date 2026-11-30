// The agent form for a Library profile: the agent form plus tool choices and voice and memory presets.
import * as React from "react";
import { assetKinds, isAssetKind, isProfileAsset, mergeConnections, type LibraryAsset, type Person, type Toolset } from "@noopolis/model";
import { assetConnections, catalog, sharedItems, type LibraryItem, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Choice } from "../../ui/components.ts";
import { personForm } from "../shared/index.ts";
import type { LibraryStore, SavedEntry } from "./library-store.ts";

// A tool or preset the form offers: a catalog asset, an attached toolset, or an imported library entry.
type Offer = LibraryAsset & { id: string };

const asOffer = (item: LibraryItem): Offer => ({ ...item, kind: item.kind ?? "" });

// Tracks preset loads so the form cannot be saved while one is still filling a document.
interface Loading { count: number }

function formOf(node: Element | null): HTMLFormElement | null {
  return node?.closest("form") ?? null;
}

const shown = (form: HTMLFormElement): boolean => form.isConnected && !!form.closest("dialog")?.open;

interface PresetPickerProps {
  title: string;
  name: string;
  target: string;
  choices: Offer[];
  resolve: (entry: Offer | undefined) => Promise<LibraryAsset>;
  loading: Loading;
}

function PresetPicker({ title, name, target, choices, resolve, loading }: PresetPickerProps): React.JSX.Element {
  const row = React.useRef<HTMLDivElement>(null);
  const [picked, setPicked] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const options: [id: string, label: string][] = [["", "Choose a preset"], ...choices.map((a): [string, string] => [a.id, a.name])];
  async function apply(): Promise<void> {
    const form = formOf(row.current);
    if (!form) return;
    const picker = row.current?.querySelector("select");
    const id = picked;
    const save = form.querySelector<HTMLButtonElement>('[type="submit"]');
    const error = form.querySelector(".form-error");
    setBusy(true);
    loading.count++;
    if (save) save.disabled = true;
    if (error) error.textContent = "";
    try {
      const asset = await resolve(choices.find((a) => a.id === id));
      const field = form.elements.namedItem(target);
      if (picker?.value === id && shown(form) && field instanceof HTMLTextAreaElement) {
        field.value = asset.text ?? "";
        field.focus();
      }
    } catch (err) {
      if (error) error.textContent = err instanceof Error ? err.message : String(err);
    } finally {
      setBusy(false);
      loading.count--;
      if (save) save.disabled = loading.count > 0;
    }
  }
  return (
    <div className="preset-apply-row" ref={row}>
      <label className="field"><span>{title}</span>
        <select aria-label={title} name={name} defaultValue="" onChange={(event) => setPicked(event.currentTarget.value)}>
          {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <button className="button outline" type="button" disabled={busy || !picked} onClick={() => void apply()}>Use preset</button>
    </div>
  );
}

export interface LibraryAgentOptions {
  profile: Person | null;
  original: SavedEntry | null;
  data: LibraryWorkspace;
  libraries: LibraryStore;
  onSaved: () => void;
}

export function editLibraryAgent({ profile, original, data, libraries, onSaved }: LibraryAgentOptions): void {
  const entries: Offer[] = [...catalog(data), ...data.libraries.flatMap(sharedItems).filter((a) => isAssetKind(a.kind)).map(asOffer)];
  const attachments = new Map<string, Toolset>((profile?.toolsets || []).map((a) => [a.id, a]));
  const tools = new Map<string, Offer>(entries.filter((a) => !isProfileAsset(a)).map((a) => [a.id, a]));
  for (const [id, asset] of attachments) if (!tools.has(id)) tools.set(id, { ...asset, kind: asset.kind ?? "" });
  const resolve = async (entry: Offer | undefined): Promise<LibraryAsset> => {
    if (!entry) throw Error("Choose an existing library item without circular references.");
    if (!entry.shared) return entry;
    const definition = await libraries.resolve(entry.id);
    if (!("asset" in definition)) throw Error("The definition does not match the listed kind (" + entry.kind + ").");
    return definition.asset;
  };
  const loading: Loading = { count: 0 };
  const picker = (kind: string, key: string, title: string): React.ReactNode => {
    const choices = entries.filter((entry) => entry.kind === kind);
    return choices.length ? <PresetPicker title={title} name={key + "Preset"} target={key} choices={choices} resolve={resolve} loading={loading} /> : undefined;
  };
  const toolsPanel = (
    <details className="profile-details">
      <summary>Tools and connections</summary>
      {[...tools.values()].map((a) => (
        <Choice key={a.id} name="profile-tool" value={a.id} defaultChecked={attachments.has(a.id)}>
          <span>{a.name} <small>({isAssetKind(a.kind) ? assetKinds[a.kind] : "Toolset"})</small></span>
        </Choice>
      ))}
    </details>
  );

  const dialog = personForm(null, profile, null, async (fields, values) => {
    const selected = await Promise.all(values.getAll("profile-tool").map(String).map(async (id): Promise<Toolset> => {
      const attached = attachments.get(id);
      if (attached) return attached;
      const asset = await resolve(tools.get(id));
      return { id, kind: asset.kind, name: asset.name, notes: asset.notes, connections: assetConnections(data, asset) };
    }));
    if (!form || !shown(form)) return;
    const agent: Person = { ...profile, ...fields, toolsets: selected };
    mergeConnections([...agent.tools, ...selected.flatMap((a) => a.connections)]);
    libraries.saveProfile(agent, original);
    onSaved();
  }, null, {
    title: profile ? "Edit agent" : "New agent", submit: original ? "Save changes" : "Save to My library",
    names: data.savedAgents.map((a) => a.name),
    profile: {
      className: "library-agent-form",
      tools: toolsPanel,
      soulPreset: picker("personality", "soul", "Voice preset"),
      seedPreset: picker("memory", "seed", "Starting memory preset"),
      promptPlaceholder: "Leave blank to generate instructions from the profile when used in a project.",
    },
  });
  const form = dialog.querySelector("form");
}

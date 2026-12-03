// The agent form: tabbed modal for identity, groups, runtime/memory and prompts.
import * as React from "react";
import { isHousehold, portraitOf, promptPreview, suggestCallSign, traitsOf, uid, type Person, type Society, type Team } from "@noopolis/model";
import { robotFaces } from "../../ui/index.ts";
import { Field, FormDialog, Icon, SegmentedTabs, SelectField, type Choices, type TabOption } from "../../ui/components.ts";
import { ToggleSwitch } from "../../ui/Switch.tsx";
import { householdRole } from "../../worlds/contract/index.ts";
import { memorySettings, readAgentSettings, runtimeName, runtimes } from "./agent-settings.ts";
import { openDialog } from "./dialog.tsx";
import { PromptField, promptValue, requiredName, textValue } from "./form-values.tsx";
import { groupIcon } from "./group-icon.ts";
import { Portrait } from "./Portrait.tsx";

type Face = Pick<Person, "id" | "name" | "portrait">;
type AgentTab = "identity" | "groups" | "tools" | "runtime" | "prompts";
type DocTab = "prompt" | "soul" | "seed";

function PortraitPicker({ person }: { person: Face | null | undefined }): React.JSX.Element | null {
  if (robotFaces) return null;
  const current = person ? portraitOf(person) : -1;
  return (
    <fieldset className="portrait-picker">
      <legend>Portrait</legend>
      {Array.from({ length: 10 }, (_, i) => {
        const index = i - 1, title = i ? "Portrait " + i : "Initials";
        return (
          <label key={index} title={title}>
            <input type="radio" name="portrait" value={index} aria-label={title} defaultChecked={index === current} />
            <Portrait agent={{ id: "portrait-" + index, name: person?.name || "Aa", portrait: index }} />
          </label>
        );
      })}
    </fieldset>
  );
}

function GroupPicker({
  teams,
  selected,
  onToggle,
}: {
  teams: Team[];
  selected: readonly string[];
  onToggle: (id: string) => void;
}): React.JSX.Element {
  return (
    <div className="agent-tab-stack">
      <p className="agent-section-hint">Select the groups and teams this agent belongs to.</p>
      <div className="agent-chip-grid" role="group" aria-label="Groups">
        {teams.map((team) => {
          const active = selected.includes(team.id);
          return (
            <button
              key={team.id}
              type="button"
              className="agent-group-card"
              aria-pressed={active}
              onClick={() => onToggle(team.id)}
            >
              <span className="agent-group-icon"><Icon name={groupIcon(team)} /></span>
              <span className="agent-group-copy">
                <strong className="t-clip">{team.name}</strong>
                <small className="t-clip">{team.groupType || "Team"}</small>
              </span>
              <span className="agent-group-check" aria-hidden="true">
                {active && <Icon name="check" />}
              </span>
            </button>
          );
        })}
      </div>
      {selected.map((id) => <input key={id} type="hidden" name="teams" value={id} />)}
    </div>
  );
}

// Runtime and private memory fields. Switches submit via Base UI Switch's hidden input.
function RuntimePanel({ person }: { person: Person | null }): React.JSX.Element {
  const memory = memorySettings(person);
  const [runtime, setRuntime] = React.useState(runtimeName(person));
  const [remembers, setRemembers] = React.useState(memory.enabled);
  const [dreams, setDreams] = React.useState(memory.dreams);
  const choices: [string, string][] = runtimes.map(([id, name, extra]) => [id, name + (extra ? " (adapter required)" : "")]);
  if (!choices.some(([id]) => id === runtimeName(person))) choices.push([runtimeName(person), runtimeName(person)]);
  const scripted = runtime === "scripted-voice";
  const needsAdapter = runtimes.some(([id, , extra]) => id === runtime && extra);
  return (
    <div className="agent-tab-stack">
      <div className="agent-settings-card">
        <SelectField
          title="Runtime"
          name="runtime"
          choices={choices}
          value={runtimeName(person)}
          onChange={(event) => setRuntime(event.currentTarget.value)}
        />
        <p className="setting-note">
          Engine that runs this agent when exported. Daimon, OpenClaw and PicoClaw work out of the box.
        </p>
        <Field
          title="Speaking lines (one per round)"
          name="lines"
          value={person?.runtime && typeof person.runtime === "object" ? person.runtime.options?.lines?.join("\n") : ""}
          area
          rows={4}
          hidden={!scripted}
          disabled={!scripted}
          required={scripted}
        />
        <p className="setting-note" data-runtime-note="" hidden={!needsAdapter}>
          Export saves this target. Compiling it requires a compatible Spawnfile adapter.
        </p>
      </div>

      <div className="agent-settings-card agent-memory-card">
        <div className="agent-card-head">
          <h3>Private memory</h3>
          <p className="setting-note">
            Mneme stores personal notes across sessions; dreaming summarizes older memories on a schedule.
          </p>
        </div>
        <div className="agent-switch-list">
          <ToggleSwitch
            label="Use Mneme memory"
            description="Persist personal notes and recall across runs"
            name="memory"
            checked={remembers}
            onCheckedChange={(on) => {
              setRemembers(on);
              if (!on) setDreams(false);
            }}
          />
          <ToggleSwitch
            label="Dream on a schedule"
            description="Periodically consolidate older memories"
            name="dreams"
            checked={remembers && dreams}
            disabled={!remembers}
            onCheckedChange={setDreams}
          />
        </div>
        {remembers && dreams && (
          <div className="agent-interval-wrap">
            <Field title="Dream interval" name="interval" value={memory.interval} placeholder="24h" />
          </div>
        )}
        <p className="setting-note" data-dream-note="" hidden={!(runtime === "daimon" && remembers && dreams)}>
          The Spawnfile records this schedule. Automatic dream jobs currently require OpenClaw or PicoClaw.
        </p>
      </div>
    </div>
  );
}

// What a Library profile adds: tools panel and optional preset pickers above SOUL.md and MEMORY.md.
export interface ProfileExtras {
  className: string;
  tools: React.ReactNode;
  soulPreset?: React.ReactNode;
  seedPreset?: React.ReactNode;
  // Shown in an empty AGENTS.md field.
  promptPlaceholder: string;
}

export interface PersonFormOptions { title?: string; submit?: string; names?: string[]; profile?: ProfileExtras }

interface AgentFormDialogProps {
  s: Society | null;
  p: Person | null;
  parent: string | null;
  onSave: (agent: Person, data: FormData) => unknown;
  remove?: (() => void) | null | undefined;
  options: PersonFormOptions;
}

const docTabs: readonly TabOption[] = [
  { value: "prompt", label: "AGENTS.md" },
  { value: "soul", label: "SOUL.md" },
  { value: "seed", label: "MEMORY.md" },
];

function AgentFormDialog({ s, p, parent, onSave, remove, options }: AgentFormDialogProps): React.JSX.Element {
  const teams = s?.teams || [];
  const initialTeamIds = p?.teamIds || (parent ? [parent] : []);
  const generated = p && s ? promptPreview(s, p.id) : p?.instructions || "";
  const existingNames = options.names || s?.people.map((person) => person.name) || [];
  const initialName = p?.name ?? (robotFaces ? suggestCallSign(existingNames) : "");
  const preview: Face | null = robotFaces && !p ? { id: uid(initialName), name: initialName } : p;
  const households: Choices = [["adult", "Adult"], ["child", "Child"]];
  const extras = options.profile;

  const [activeTab, setActiveTab] = React.useState<AgentTab>("identity");
  const [docTab, setDocTab] = React.useState<DocTab>("prompt");
  const [selectedTeams, setSelectedTeams] = React.useState<string[]>(initialTeamIds);
  const nameRef = React.useRef<HTMLInputElement>(null);

  const toggleTeam = (id: string): void => {
    setSelectedTeams((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleSuggestName = (): void => {
    const input = nameRef.current;
    if (!input) return;
    input.value = suggestCallSign([...existingNames, input.value]);
    input.focus();
  };

  const tabOptions: TabOption[] = [
    { value: "identity", label: "Identity" },
    ...(teams.length > 0 ? [{ value: "groups", label: "Groups", count: selectedTeams.length }] : []),
    ...(extras?.tools ? [{ value: "tools", label: "Tools" }] : []),
    { value: "runtime", label: "Runtime" },
    { value: "prompts", label: "Prompts" },
  ];

  const handleSubmit = (f: FormData): unknown => {
    if (!textValue(f, "name")) setActiveTab("identity");
    const name = requiredName(f);
    const picked = f.getAll("teams").map(String);
    const prior = p?.teamIds || [];
    const teamIds = [...prior.filter((id) => picked.includes(id)), ...picked.filter((id) => !prior.includes(id))];
    if (s?.rootGroupId && !teamIds.length) teamIds.push(s.rootGroupId);
    const household = textValue(f, "householdRole") || p?.householdRole;
    const prompt = promptValue(f, "prompt", p?.prompt, generated);
    const soul = promptValue(f, "soul", p?.soul);
    const seed = promptValue(f, "seed", p?.seed);
    let settings: ReturnType<typeof readAgentSettings>;
    try {
      settings = readAgentSettings(f, p);
    } catch (err) {
      setActiveTab("runtime");
      throw err;
    }
    const agent: Person = {
      id: preview?.id || uid(name),
      name,
      role: textValue(f, "role"),
      ...(household ? { householdRole: household } : {}),
      portrait: f.has("portrait") ? Number(f.get("portrait")) : p ? portraitOf(p) : -1,
      traits: [...new Set(textValue(f, "traits").split(",").map((t) => t.trim()).filter(Boolean))],
      story: textValue(f, "story"),
      goal: textValue(f, "goal"),
      instructions: p?.instructions || "",
      tools: p?.tools || [],
      ...(prompt === undefined ? {} : { prompt }),
      ...(soul === undefined ? {} : { soul }),
      ...(seed === undefined ? {} : { seed }),
      ...settings,
      teamIds,
    };
    return onSave(agent, f);
  };

  const title = options.title || (p ? "Edit " + p.name : "New agent");
  const subtitle = p ? p.role || "Agent profile" : "Identity, runtime and instructions";
  const formClass = ["agent-edit-form", extras?.className].filter(Boolean).join(" ");

  return (
    <FormDialog
      title={title}
      subtitle={subtitle}
      leading={preview ? <span className="avatar"><Portrait agent={preview} /></span> : <Icon name="agent" />}
      headerBottom={
        <SegmentedTabs
          value={activeTab}
          onChange={(next) => setActiveTab(next as AgentTab)}
          options={tabOptions}
          label="Agent editor sections"
          className="agent-modal-tabs"
        />
      }
      submit={options.submit || (p ? "Save" : "Create agent")}
      onSubmit={handleSubmit}
      onRemove={p ? remove : null}
      className={formClass}
      noValidate
    >
      <section className="agent-tab-panel" hidden={activeTab !== "identity"}>
        <div className="agent-field-row">
          <div className="field">
            <div className="field-head">
              <label htmlFor="agent-name-input">{robotFaces ? "Call sign or name" : "Full name"}</label>
              {robotFaces && (
                <button
                  type="button"
                  className="name-suggestion"
                  data-suggest-name=""
                  onClick={handleSuggestName}
                >
                  Suggest call sign
                </button>
              )}
            </div>
            <input
              ref={nameRef}
              id="agent-name-input"
              aria-label={robotFaces ? "Call sign or name" : "Full name"}
              name="name"
              defaultValue={initialName}
              maxLength={240}
              required
            />
          </div>
          <Field title="Role" name="role" value={p?.role} placeholder="Lead editor, researcher..." />
        </div>
        {s && teams.some(isHousehold) && (
          <SelectField title="Household role" name="householdRole" choices={households} value={householdRole(p, s.relations)} />
        )}
        <PortraitPicker person={preview} />
        <Field
          title="Personality traits, separated by commas"
          name="traits"
          value={p ? traitsOf(p).join(", ") : ""}
          placeholder="Curious, methodical, concise"
        />
        <Field title="Storyline" name="story" value={p?.story} area rows={3} placeholder="Background and perspective..." />
        <Field title="Current goal" name="goal" value={p?.goal} area rows={2} placeholder="Immediate focus..." />
      </section>

      {teams.length > 0 && (
        <section className="agent-tab-panel" hidden={activeTab !== "groups"}>
          <GroupPicker teams={teams} selected={selectedTeams} onToggle={toggleTeam} />
        </section>
      )}

      {extras?.tools && (
        <section className="agent-tab-panel" hidden={activeTab !== "tools"}>
          {extras.tools}
        </section>
      )}

      <section className="agent-tab-panel" hidden={activeTab !== "runtime"}>
        <RuntimePanel person={p} />
      </section>

      <section className="agent-tab-panel agent-prompts-panel" hidden={activeTab !== "prompts"}>
        <SegmentedTabs
          value={docTab}
          onChange={(next) => setDocTab(next as DocTab)}
          options={docTabs}
          label="Agent documents"
          className="agent-doc-switcher"
        />
        <div className="agent-doc-pane" hidden={docTab !== "prompt"}>
          <PromptField
            file="AGENTS.md"
            name="prompt"
            value={p?.prompt}
            generated={generated}
            placeholder={(p?.prompt ?? generated) ? undefined : extras?.promptPlaceholder}
          />
        </div>
        <div className="agent-doc-pane" hidden={docTab !== "soul"}>
          {extras?.soulPreset}
          <PromptField file="SOUL.md" name="soul" value={p?.soul} />
        </div>
        <div className="agent-doc-pane" hidden={docTab !== "seed"}>
          {extras?.seedPreset}
          <PromptField file="MEMORY.md" name="seed" value={p?.seed} />
        </div>
      </section>
    </FormDialog>
  );
}

// Opens the agent form for a new agent (p null) or an existing one. Without a project (s null) it edits a
// Library profile. onSave gets the agent's fields and the submitted form.
export function personForm(
  s: Society | null,
  p: Person | null,
  parent: string | null,
  onSave: (agent: Person, data: FormData) => unknown,
  remove?: (() => void) | null,
  options: PersonFormOptions = {},
): HTMLDialogElement {
  return openDialog(<AgentFormDialog s={s} p={p} parent={parent} onSave={onSave} remove={remove} options={options} />);
}

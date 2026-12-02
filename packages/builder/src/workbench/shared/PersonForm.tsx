// The agent form: profile, runtime, private memory, documents and group membership.
import * as React from "react";
import { isHousehold, portraitOf, promptPreview, suggestCallSign, traitsOf, uid, type Person, type Society } from "@noopolis/model";
import { robotFaces } from "../../ui/index.ts";
import { Choice, Field, SelectField, type Choices } from "../../ui/components.ts";
import { householdRole } from "../../worlds/contract/index.ts";
import { memorySettings, readAgentSettings, runtimeName, runtimes } from "./agent-settings.ts";
import { modal } from "./dialog.tsx";
import { PromptField, promptValue, requiredName, textValue } from "./form-values.tsx";
import { Portrait } from "./Portrait.tsx";

type Face = Pick<Person, "id" | "name" | "portrait">;

function PortraitPicker({ person }: { person: Face | null | undefined }): React.JSX.Element | null {
  if (robotFaces) {
    if (!person) return null;
    return (
      <div className="form-robot">
        <span className="avatar"><Portrait agent={person} /></span>
        <span>Agent face</span>
      </div>
    );
  }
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

// Runtime and memory fields. Only the fields that apply are shown and submitted.
function AgentSettings({ person }: { person: Person | null }): React.JSX.Element {
  const memory = memorySettings(person);
  const [runtime, setRuntime] = React.useState(runtimeName(person));
  const [remembers, setRemembers] = React.useState(memory.enabled);
  const [dreams, setDreams] = React.useState(memory.dreams);
  const choices: [string, string][] = runtimes.map(([id, name, extra]) => [id, name + (extra ? " · adapter required" : "")]);
  if (!choices.some(([id]) => id === runtimeName(person))) choices.push([runtimeName(person), runtimeName(person)]);
  const scripted = runtime === "scripted-voice";
  return (
    <>
      <SelectField title="Runtime" name="runtime" choices={choices} value={runtimeName(person)}
        onChange={(event) => setRuntime(event.currentTarget.value)} />
      <p className="setting-note">
        Engine that runs this agent when exported. Daimon, OpenClaw and PicoClaw work out of the box.
      </p>
      <Field title="Speaking lines (one per round)" name="lines" value={person?.runtime && typeof person.runtime === "object"
        ? person.runtime.options?.lines?.join("\n") : ""} area rows={4} hidden={!scripted} disabled={!scripted} required={scripted} />
      <p className="setting-note" data-runtime-note="" hidden={!runtimes.some(([id, , extra]) => id === runtime && extra)}>
        Export saves this target. Compiling it requires a compatible Spawnfile adapter.
      </p>
      <fieldset className="agent-memory">
        <legend>Private memory</legend>
        <p className="setting-note">
          Mneme stores this agent’s personal notes across sessions; dreaming summarizes older memories on a schedule.
        </p>
        <Choice name="memory" defaultChecked={memory.enabled} onChange={(event) => {
          const on = event.currentTarget.checked;
          setRemembers(on);
          if (!on) setDreams(false);
        }}>Use Mneme memory</Choice>
        <Choice name="dreams" checked={remembers && dreams} disabled={!remembers}
          onChange={(event) => setDreams(event.currentTarget.checked)}>Dream on a schedule</Choice>
        <Field title="Dream interval" name="interval" value={memory.interval} hidden={!remembers || !dreams} />
        <p className="setting-note" data-dream-note="" hidden={!(runtime === "daimon" && remembers && dreams)}>
          The Spawnfile records this schedule. Automatic dream jobs currently require OpenClaw or PicoClaw.
        </p>
      </fieldset>
    </>
  );
}

function suggestName(names: string[]) {
  return (event: React.MouseEvent<HTMLButtonElement>): void => {
    const name = event.currentTarget.form?.elements.namedItem("name");
    if (!(name instanceof HTMLInputElement)) return;
    name.value = suggestCallSign([...names, name.value]);
    name.focus();
  };
}

// What a Library profile adds: its voice and story come first, followed by tool choices, and preset pickers
// sit above SOUL.md and MEMORY.md.
export interface ProfileExtras {
  className: string;
  tools: React.ReactNode;
  soulPreset?: React.ReactNode;
  seedPreset?: React.ReactNode;
  // Shown in an empty AGENTS.md field.
  promptPlaceholder: string;
}

export interface PersonFormOptions { title?: string; submit?: string; names?: string[]; profile?: ProfileExtras }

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
  const teamIds = p?.teamIds || (parent ? [parent] : []);
  const teams = s?.teams || [];
  const generated = p && s ? promptPreview(s, p.id) : p?.instructions || "";
  const existingNames = options.names || s?.people.map((person) => person.name) || [];
  const initialName = p?.name ?? (robotFaces ? suggestCallSign(existingNames) : "");
  const preview: Face | null = robotFaces && !p ? { id: uid(initialName), name: initialName } : p;
  const households: Choices = [["adult", "Adult"], ["child", "Child"]];
  const extras = options.profile;
  const story = (
    <details className="profile-details">
      <summary>Voice and story</summary>
      {extras?.soulPreset}
      <PromptField file="SOUL.md" name="soul" value={p?.soul} />
      {extras?.seedPreset}
      <PromptField file="MEMORY.md" name="seed" value={p?.seed} />
      {(s || !robotFaces) && <PortraitPicker person={preview} />}
      <Field title="Personality traits, separated by commas" name="traits" value={p ? traitsOf(p).join(", ") : ""} />
      <Field title="Storyline" name="story" value={p?.story} area />
      <Field title="Current goal" name="goal" value={p?.goal} area />
    </details>
  );
  const body = (
    <>
      {!s && robotFaces && <PortraitPicker person={preview} />}
      <Field title={robotFaces ? "Call sign or name" : "Full name"} name="name" value={initialName} required />
      {robotFaces && (
        <button type="button" className="name-suggestion" data-suggest-name="" onClick={suggestName(existingNames)}>
          Suggest a call sign
        </button>
      )}
      <Field title="Role" name="role" value={p?.role} />
      {s && teams.some(isHousehold) && <SelectField title="Household role" name="householdRole" choices={households} value={householdRole(p, s.relations)} />}
      {extras && story}
      {extras?.tools}
      <AgentSettings person={p} />
      <PromptField file="AGENTS.md" name="prompt" value={p?.prompt} generated={generated}
        placeholder={(p?.prompt ?? generated) ? undefined : extras?.promptPlaceholder} />
      {!extras && story}
      {teams.length > 0 && (
        <fieldset>
          <legend>Groups</legend>
          {teams.map((t) => <Choice key={t.id} name="teams" value={t.id} defaultChecked={teamIds.includes(t.id)}>{t.name}</Choice>)}
        </fieldset>
      )}
    </>
  );
  return modal(
    options.title || (p ? "Edit profile" : "New agent"),
    body,
    options.submit || (p ? "Save profile" : "Create agent"),
    (f) => {
      const picked = f.getAll("teams").map(String), prior = p?.teamIds || [];
      const teamIds = [...prior.filter((id) => picked.includes(id)), ...picked.filter((id) => !prior.includes(id))];
      if (s?.rootGroupId && !teamIds.length) teamIds.push(s.rootGroupId);
      const name = requiredName(f);
      const household = textValue(f, "householdRole") || p?.householdRole;
      const prompt = promptValue(f, "prompt", p?.prompt, generated), soul = promptValue(f, "soul", p?.soul), seed = promptValue(f, "seed", p?.seed);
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
        ...readAgentSettings(f, p),
        teamIds,
      };
      return onSave(agent, f);
    },
    p ? remove : null,
    extras?.className,
  );
}

// The body looks a world's population wears: shares of looks or whole families (70% people, 20% dogs, 10% robots).
// Looks only: the mix changes how bodies are drawn, never what they do. Unset, everyone is today's robot. The Library's
// Bodies page and the world's Simulation tab both edit it here.
import * as React from "react";
import {
  bodyFamilies, bodyLooks, bodyMixLabel, bodyMixPresets, isBodyFamilyId, isSimulation, bodyLook,
  type BodyLookId, type BodyMixEntry, type Society,
} from "@noopolis/model";
import { Card, ChipButton, Icon, Note, NumberInput, Row } from "@noopolis/ui/react";
import { editProject } from "./project-edits.ts";

type MixTarget = BodyMixEntry["look"];

const targetName = (look: MixTarget): string => isBodyFamilyId(look)
  ? "All " + (bodyFamilies.find((family) => family.id === look)?.name ?? look).toLowerCase()
  : bodyLook(look).name;

/** Saves a world's mix; an empty mix or one of only robots clears it, so the world keeps today's look. */
export function setBodyMix(mix: readonly BodyMixEntry[]): void {
  editProject((society) => {
    const kept = mix.filter((entry) => entry.share > 0);
    if (!kept.length || kept.every((entry) => entry.look === "robot")) delete society.bodyLooks;
    else society.bodyLooks = { mix: kept.map((entry) => ({ look: entry.look, share: Math.round(entry.share * 1000) / 1000 })) };
    return "Body looks: " + bodyMixLabel(society.bodyLooks?.mix) + ".";
  }, { redraw: true });
}

/** Adds a look to a world's mix with a share of its own, keeping the others in proportion. */
export function addToBodyMix(project: Society, look: MixTarget, share = .2): void {
  const current = project.bodyLooks?.mix ?? [{ look: "robot" as const, share: 1 }];
  const rest = current.filter((entry) => entry.look !== look);
  const total = rest.reduce((sum, entry) => sum + entry.share, 0) || 1;
  setBodyMix([...rest.map((entry) => ({ ...entry, share: entry.share / total * (1 - share) })), { look, share }]);
}

function MixOptions(): React.JSX.Element {
  return <>
    <optgroup label="Families">
      {bodyFamilies.map((family) => <option key={family.id} value={family.id}>{targetName(family.id)}</option>)}
    </optgroup>
    <optgroup label="Looks">
      {bodyLooks.map((look) => <option key={look.id} value={look.id}>{look.name}</option>)}
    </optgroup>
  </>;
}

export function BodyMixEditor({ project }: { project: Society }): React.JSX.Element | null {
  const mix = project.bodyLooks?.mix ?? [];
  const [draft, setDraft] = React.useState<BodyMixEntry[]>(mix.length ? mix : [{ look: "robot", share: 1 }]);
  const saved = JSON.stringify(mix);
  React.useEffect(() => setDraft(mix.length ? mix : [{ look: "robot", share: 1 }]), [saved]);
  if (!isSimulation(project)) return null;
  const total = draft.reduce((sum, entry) => sum + Math.max(0, entry.share), 0);
  const change = (next: BodyMixEntry[]): void => setDraft(next);
  const unused = (): MixTarget => [...bodyFamilies.map((f) => f.id), ...bodyLooks.map((l) => l.id)]
    .find((id) => !draft.some((entry) => entry.look === id)) ?? "people";
  const dirty = JSON.stringify(draft) !== JSON.stringify(mix.length ? mix : [{ look: "robot", share: 1 }]);
  return (
    <div className="body-mix" role="group" aria-label="Body looks mix">
      <Card>
        <Row label="Wearing now"><span className="body-mix-now"><b>{bodyMixLabel(mix)}</b></span></Row>
        <Row label="Ready mixes">
          <span className="insp-chips" role="group" aria-label="Ready mixes">
            {bodyMixPresets.map((preset) => (
              <ChipButton key={preset.id} onClick={() => setBodyMix(preset.mix)}>{preset.name}</ChipButton>
            ))}
          </span>
        </Row>
        {draft.map((entry, i) => (
          <Row key={i} label={"Look " + (i + 1)}>
            <span className="insp-controls">
              <select aria-label={"Look " + (i + 1)} value={entry.look}
                onChange={(event) => change(draft.map((e, k) => k === i ? { ...e, look: event.target.value as MixTarget } : e))}>
                <MixOptions />
              </select>
              <NumberInput min={0} max={100} step={1} aria-label={"Share of " + targetName(entry.look) + " in percent"}
                value={Math.round(entry.share * 100)}
                onChange={(event) => change(draft.map((e, k) => k === i ? { ...e, share: Math.min(100, Math.max(0, Number(event.target.value) || 0)) / 100 } : e))} />
              <span className="body-mix-share">{total > 0 ? Math.round(Math.max(0, entry.share) / total * 100) : 0}%</span>
              <button type="button" className="icon-btn" aria-label={"Remove " + targetName(entry.look)}
                onClick={() => change(draft.filter((_, k) => k !== i))}><Icon name="x" /></button>
            </span>
          </Row>
        ))}
        <Row label="Change">
          <span className="insp-controls">
            <button type="button" className="button quiet" onClick={() => change([...draft, { look: unused(), share: .1 }])}><Icon name="plus" />Add a look</button>
            <button type="button" className="button ink" disabled={!dirty} onClick={() => setBodyMix(draft)}>Apply mix</button>
          </span>
        </Row>
      </Card>
      <Note>Shares are relative and looks only: a person's own look in their Profile wins over the mix.</Note>
    </div>
  );
}

/** A person's own look, or the world's mix. */
// mix names the look the world's mix gives this body, shown beside World mix.
export function BodyLookPicker({ value, onChange, id, mix }: {
  value: BodyLookId | undefined; onChange: (look: BodyLookId | undefined) => void; id?: string; mix?: string | undefined;
}): React.JSX.Element {
  return (
    <select id={id} className="ds-inline" aria-label="Body look" value={value ?? ""}
      onChange={(event) => onChange(event.target.value ? event.target.value as BodyLookId : undefined)}>
      <option value="">{mix ? "World mix: " + mix : "World mix"}</option>
      {bodyFamilies.map((family) => (
        <optgroup key={family.id} label={family.name}>
          {bodyLooks.filter((look) => look.family === family.id).map((look) => <option key={look.id} value={look.id}>{look.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

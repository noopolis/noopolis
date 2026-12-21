// The V33 New home and New shop flows (Design-Board v33-desktop-addhome, addshop): pick a preset, copy an existing place
// or start blank, then configure it with the group setup (name, purpose, people, where). The place is a draft in the
// project from the first click; its building highlights on the map while it is chosen.
import * as React from "react";
import { type Society, type Team } from "@noopolis/model";
import { Icon, PanelBody } from "@noopolis/ui/react";
import { type GroupDraft, type ViewState } from "../shared/index.ts";
import { copyablePlace, homePresets, peopleAt, shopPresets, type PlacePreset } from "./build-flows.ts";
import { FlowCta, FlowHead, LabelRow, PresetCard, StartPair, StepBar } from "./BuildFlowParts.tsx";
import { cancelDraft, changeGroup, confirmDraft } from "./draft-actions.ts";
import { useDraftLeave } from "./draft-fields.tsx";
import { resizeGroup } from "./group-draft.ts";
import { NewGroupPanel } from "./NewGroupPanel.tsx";
import { placeKindOf, setPlaceKind } from "./place-kind.ts";

const words = {
  home: { title: "New home", type: "Home type", choose: "Choose a home type", presets: "Home presets", note: "Automatic room layout",
    blank: "Empty home", copyNote: "Existing homes", add: "Add home" },
  shop: { title: "New shop", type: "Shop type", choose: "Choose a shop type", presets: "Shop presets", note: "Storefronts & goods",
    blank: "Empty storefront", copyNote: "Existing shops", add: "Add shop" },
} as const;

export function AddPlace({ s, ui, draft, flow }: { s: Society; ui: ViewState; draft: GroupDraft; flow: "home" | "shop" }): React.JSX.Element | null {
  useDraftLeave(ui);
  const [step, setStep] = React.useState(0);
  const [picked, setPicked] = React.useState("");
  const team = s.teams.find((group) => group.id === draft.id);
  if (!team) return null;
  const w = words[flow];
  const presets = flow === "home" ? homePresets() : shopPresets();
  const copy = copyablePlace(s, flow, draft.id);
  // A preset or a copy sets the kind (shops) and how many people start there, as one change the map draws.
  const shape = (id: string, kind: string | undefined, people: number, from?: Team): void => {
    setPicked(id);
    changeGroup(ui, draft, (society, t) => {
      if (kind) setPlaceKind(society, t, kind, draft);
      if (from?.description && !draft.described) t.description = from.description;
      resizeGroup(society, draft, people);
    }, true);
  };
  const pick = (preset: PlacePreset): void => shape(preset.id, preset.kind, preset.people);
  const configure = (): void => setStep(1);
  const sheetFoot = <div className="v33-sheet-foot-split">
    <button type="button" className="v33-flow-ghost" onClick={() => cancelDraft(ui)}><Icon name="x" />Cancel</button>
    <FlowCta label={w.add} icon="check" onClick={() => confirmDraft(ui)} />
  </div>;

  return <>
    <FlowHead title={w.title} sub={"Step " + (step + 1) + " of 2 · " + (step ? "Configure " + team.name : w.choose)}
      back={step ? () => setStep(0) : () => cancelDraft(ui)} backLabel={step ? "Back" : "Cancel " + w.title.toLowerCase()} />
    {step === 0 ? <PanelBody label={w.title} foot={<FlowCta label={"Configure " + flow} onClick={configure} />}>
        <StepBar steps={[w.type, "Configure"]} at={0} go={setStep} />
        <LabelRow title={w.presets} note={w.note} />
        <div className="v33-preset-grid">
          {presets.map((preset) => <PresetCard key={preset.id} art={preset} title={preset.label} pressed={picked === preset.id}
            sub={preset.meta} badge={flow === "shop" ? preset.people + " staff" : undefined}
            onPick={() => { pick(preset); configure(); }} />)}
        </div>
        <LabelRow title="Or copy or start blank" note={w.copyNote} />
        <StartPair copy={!!copy} copySub={copy?.name ?? ""} copyFace={<Icon name={flow === "home" ? "home" : "marketplace"} />}
          onCopy={() => { if (copy) shape("copy", flow === "shop" ? placeKindOf(copy) : undefined, peopleAt(s, copy), copy); configure(); }}
          blankSub={w.blank} onBlank={() => { shape("blank", flow === "shop" ? "market" : undefined, 0); configure(); }} />
    </PanelBody> : <>
      <div className="v33-flow-steps-row"><StepBar steps={[w.type, "Configure"]} at={1} go={setStep} /></div>
      <NewGroupPanel s={s} ui={ui} draft={draft} flow={{ foot: sheetFoot }} />
    </>}
  </>;
}

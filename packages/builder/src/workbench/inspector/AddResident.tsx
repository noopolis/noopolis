// The V33 New resident flow (Design-Board v33-desktop-addperson, addpersoncopy, addpersonkind, addpersonprofile): start
// from a preset, a copy or blank, choose how they think, then fill in their profile. The resident is a draft in the
// project from the first click, drawn on the map; Add resident keeps them and Back from the first step takes them out.
import * as React from "react";
import { agentBody, livesAt, sceneLayout, setAgentMind, suggestMemberName, type Person, type Society } from "@noopolis/model";
import { Icon, PanelBody } from "@noopolis/ui/react";
import { Portrait, type AgentDraft, type ViewState } from "../shared/index.ts";
import { applyResidentPreset, blankResident, copyableResidents, copyResident, residentPresets } from "./build-flows.ts";
import { FlowCta, FlowHead, LabelRow, PresetCard, StartPair, StepBar } from "./BuildFlowParts.tsx";
import { cancelDraft, changeAgent, confirmDraft } from "./draft-actions.ts";
import { useDraftLeave } from "./draft-fields.tsx";
import { ResidentFields } from "./ResidentFields.tsx";
import { ResidentTabList, ResidentTabPanel, type ResidentTab } from "./ResidentTabs.tsx";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";

type Step = "start" | "copy" | "kind" | "configure";
const stepIndex: Record<Step, number> = { start: 0, copy: 0, kind: 1, configure: 2 };
const STEPS = ["Start", "Kind", "Configure"] as const;
const kinds = {
  llm: { title: "LLM agent", sub: "AI model · Exports to Spawnfile", icon: "nodes",
    text: "Thinks with an AI model, keeps Mneme memory, and writes AGENTS.md on export.", tags: ["Daimon runtime", "Your model", "Mneme memory"] },
  mechanical: { title: "Mechanical", sub: "Simple rules · Browser only", icon: "cog",
    text: "Follows fixed routines and body needs with zero model calls. Best for crowds.", tags: ["Fixed rules", "0 model calls", "Browser preview"] },
} as const;

const firstName = (name: string): string => name.split(/\s+/)[0] || name;

function CopyList({ s, draft, onPick }: { s: Society; draft: AgentDraft; onPick(from: Person): void }): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const all = copyableResidents(s, draft.id);
  const shown = all.filter((p) => (p.name + " " + p.role).toLowerCase().includes(query.trim().toLowerCase())).slice(0, 24);
  return <>
    <label className="v33-flow-search"><Icon name="search" />
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search residents"
        placeholder={"Search " + all.length + " residents"} />
    </label>
    <LabelRow title="Pick a template resident" note="Traits, routine & look copied" />
    <div className="v33-flow-roster" role="list" aria-label="Residents to copy">
      {shown.map((p) => <button key={p.id} type="button" role="listitem" className="v33-row" data-copy-from={p.id} onClick={() => onPick(p)}>
        <i className="v33-face"><Portrait agent={p} society={s} /></i>
        <span><b>{p.name}</b><small>{p.role || "Resident"}</small></span>
        <em className={"v33-kind-pill is-" + agentBody(s, p)}>{kinds[agentBody(s, p)].title}</em>
      </button>)}
    </div>
  </>;
}

export function AddResident({ s, ui, draft, data }: { s: Society; ui: ViewState; draft: AgentDraft; data: LibraryWorkspace }): React.JSX.Element | null {
  useDraftLeave(ui);
  const [step, setStep] = React.useState<Step>("start");
  const [picked, setPicked] = React.useState<string>("");
  const [tab, setTab] = React.useState<ResidentTab>("profile");
  const person = s.people.find((p) => p.id === draft.id);
  if (!person) return null;
  const first = firstName(person.name), body = agentBody(s, person);
  const home = livesAt(s, person)?.name ?? s.name;
  const presets = residentPresets(s);
  const copies = copyableResidents(s, draft.id);
  const to = (next: Step): void => setStep(next);
  const backStep: Record<Step, () => void> = {
    start: () => cancelDraft(ui), copy: () => to("start"), kind: () => to(picked === "copy" ? "copy" : "start"), configure: () => to("kind"),
  };
  const subs: Record<Step, string> = {
    start: "Choose how to start", copy: "Copy an existing resident", kind: "How they think", configure: kinds[body].title,
  };
  const pickedLine = picked === "copy" ? "Copied resident · " + home
    : presets.find((p) => p.id === picked) ? (person.role || "Resident") + " preset · " + home : (person.role || "Empty profile") + " · " + home;
  const reroll = (): void => {
    const name = suggestMemberName(s.people.filter((p) => p.id !== person.id).map((p) => p.name), undefined, sceneLayout(s));
    changeAgent(draft, (p) => { p.name = name; }, true);
  };

  const foot = step === "start" ? <FlowCta label="Choose kind" onClick={() => to("kind")} />
    : step === "kind" ? <FlowCta label={"Configure " + first} onClick={() => to("configure")} />
      : step === "configure" ? <div className="v33-sheet-foot-split">
        <button type="button" className="v33-flow-ghost" onClick={reroll}><Icon name="reset" />Reroll</button>
        <FlowCta label="Add resident" icon="check" onClick={() => confirmDraft(ui)} />
      </div> : undefined;

  const flowHead = <FlowHead title="New resident" sub={"Step " + (stepIndex[step] + 1) + " of 3 · " + subs[step]} back={backStep[step]}
      backLabel={step === "start" ? "Cancel new resident" : "Back"} />;
  const stepBar = <StepBar steps={STEPS} at={stepIndex[step]} go={(index) => to(index === 0 ? "start" : index === 1 ? "kind" : "configure")} />;
  if (step === "configure") {
    // The full sidebar the kind step promises: the picked strip and the six sections pinned, each section's editor below.
    const head = <div className="v33-resident-head">
      {stepBar}
      <div className="v33-picked is-large">
        <i className="v33-face"><Portrait agent={person} society={s} /></i>
        <span><b>{person.name}</b><small className="t-clip">{[person.role || "Resident", home].join(" · ")}</small></span>
        <em className={"v33-kind-pill is-" + body}>{kinds[body].title}</em>
      </div>
      <ResidentTabList tab={tab} onTab={setTab} />
    </div>;
    return <>
      {flowHead}
      {tab === "profile" ? <PanelBody label="New resident" head={head} foot={foot}>
        <div role="tabpanel" id="resident-tab-panel" aria-labelledby="resident-tab-profile" data-resident-tab="profile">
          <ResidentFields s={s} ui={ui} draft={draft} />
        </div>
      </PanelBody> : <>{head}<ResidentTabPanel tab={tab} s={s} person={person} ui={ui} data={data} foot={foot} /></>}
    </>;
  }

  return <>
    {flowHead}
    <PanelBody label="New resident" foot={foot}>
      {stepBar}
      {step === "start" && <>
        <LabelRow title="Start from a preset" note="Visual templates" />
        <div className="v33-preset-grid">
          {presets.map((preset) => <PresetCard key={preset.id} art={preset} title={preset.role} sub={preset.shift} pressed={picked === preset.id}
            face={<Portrait agent={person} society={s} />}
            onPick={() => { setPicked(preset.id); changeAgent(draft, (p) => applyResidentPreset(p, preset), true); to("kind"); }} />)}
        </div>
        <LabelRow title="Or copy or start blank" note={copies.length + " residents"} />
        <StartPair copy={copies.length > 0} copySub={copies.slice(0, 2).map((p) => firstName(p.name)).join(", ") + (copies.length > 2 ? "..." : "")}
          copyFace={copies[0] ? <Portrait agent={copies[0]} society={s} /> : null} onCopy={() => to("copy")} blankSub="Empty profile"
          onBlank={() => { setPicked("blank"); changeAgent(draft, blankResident, true); to("kind"); }} />
      </>}
      {step === "copy" && <CopyList s={s} draft={draft}
        onPick={(from) => { setPicked("copy"); changeAgent(draft, (p) => copyResident(p, from), true); to("kind"); }} />}
      {step === "kind" && <>
        <div className="v33-picked">
          <i className="v33-face"><Portrait agent={person} society={s} /></i>
          <span><b>{person.name}</b><small className="t-clip">{pickedLine}</small></span>
          <em className={"v33-kind-pill is-" + body}>{kinds[body].title}</em>
        </div>
        {(["llm", "mechanical"] as const).map((id) => <button key={id} type="button" className="v33-kind-card" data-kind={id} aria-pressed={body === id}
          onClick={() => changeAgent(draft, (p) => setAgentMind(p, { body: id === "llm" ? "llm" : "mechanical" }), true)}>
          <span className="v33-kind-head">
            <i><Icon name={kinds[id].icon} /></i>
            <span><b>{kinds[id].title}</b><small>{kinds[id].sub}</small></span>
            <Icon name={body === id ? "check" : "right"} />
          </span>
          <p>{kinds[id].text}</p>
          <span className="v33-tags">{kinds[id].tags.map((tag) => <span key={tag}>{tag}</span>)}</span>
        </button>)}
        <div className="v33-flow-note"><Icon name="layers" /><span>Next: full sidebar with Profile, Mind, Memory, Routine, Ties and Look.</span></div>
      </>}
    </PanelBody>
  </>;
}

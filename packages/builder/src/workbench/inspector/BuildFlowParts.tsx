// The pieces every V33 Build flow sheet shares: its header with a way back, the step bar, picture preset cards, the
// copy or start blank pair and the foot's call to action.
import * as React from "react";
import { Icon, PanelHeader } from "@noopolis/ui/react";
import type { PresetArt } from "./build-flows.ts";

export function FlowHead({ title, sub, back, backLabel }: { title: string; sub: string; back(): void; backLabel: string }): React.JSX.Element {
  return <PanelHeader className="v33-sheet-head has-back" title={title} subtitle={sub}
    avatar={<button type="button" className="v33-sheet-back" aria-label={backLabel} title={backLabel} onClick={back}><Icon name="left" /></button>} />;
}

/** Numbered steps; the ones already reached can be clicked to go back. */
export function StepBar({ steps, at, go }: { steps: readonly string[]; at: number; go(step: number): void }): React.JSX.Element {
  return <ol className="v33-steps" aria-label="Steps">
    {steps.map((label, index) => <li key={label}>
      <button type="button" aria-current={index === at ? "step" : undefined} disabled={index > at} onClick={() => go(index)}>
        <i>{index + 1}</i><span>{label}</span>
      </button>
    </li>)}
  </ol>;
}

export function LabelRow({ title, note }: { title: string; note: string }): React.JSX.Element {
  return <div className="v33-flow-label"><b>{title}</b><small>{note}</small></div>;
}

export function PresetCard({ art, title, sub, pressed, onPick, badge, face }: {
  art: PresetArt; title: string; sub: string; pressed: boolean; onPick(): void; badge?: string | undefined; face?: React.ReactNode;
}): React.JSX.Element {
  const style: Record<string, string> = { "--art-pos": art.pos, "--art-size": art.size };
  return <button type="button" className="v33-preset-card" aria-pressed={pressed} onClick={onPick}>
    <span className="v33-preset-art" data-art={art.art} style={style}>
      {face && <span className="v33-preset-face">{face}</span>}
      {badge && <em>{badge}</em>}
    </span>
    <span className="v33-preset-copy"><b>{title}</b><small>{sub}</small></span>
  </button>;
}

export function StartPair({ copy, copySub, copyFace, onCopy, blankSub, onBlank }: {
  copy?: boolean; copySub: string; copyFace: React.ReactNode; onCopy(): void; blankSub: string; onBlank(): void;
}): React.JSX.Element {
  return <div className="v33-start-pair">
    {copy !== false && <button type="button" className="v33-mini-card" data-flow-start="copy" onClick={onCopy}>
      <i>{copyFace}</i><span><b>Copy existing</b><small className="t-clip">{copySub}</small></span>
    </button>}
    <button type="button" className="v33-mini-card is-blank" data-flow-start="blank" onClick={onBlank}>
      <i><Icon name="plus" /></i><span><b>Start blank</b><small>{blankSub}</small></span>
    </button>
  </div>;
}

export function FlowCta({ label, icon = "arrow", onClick }: { label: string; icon?: "arrow" | "check"; onClick(): void }): React.JSX.Element {
  return <button type="button" className="v33-flow-cta" data-flow-cta="" onClick={onClick}><span>{label}</span><Icon name={icon} /></button>;
}

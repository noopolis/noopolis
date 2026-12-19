// The V33 evidence bar: while What changed? is open it takes the playback bar's place (Design-Board DecisionBar), with
// the person, the moment read and one action. The playback bar is only hidden, never unmounted, so closing the
// evidence brings it back as it was, clock and controls untouched.
import * as React from "react";
import { createPortal } from "react-dom";
import { Icon } from "@noopolis/ui/react";
import type { IconName } from "@noopolis/ui";

export interface EvidenceBarProps {
  name: string;
  moment: string;
  onPerson(): void;
  action: { label: string; icon: IconName; id: string; run(): void };
}

interface Place { left: number; top: number; width: number; height: number }

const DOCK = ".live-dock";

export function EvidenceBar({ name, moment, onPerson, action }: EvidenceBarProps): React.JSX.Element {
  const [place, setPlace] = React.useState<Place | null>(null);
  React.useLayoutEffect(() => {
    document.body.dataset["evidenceBar"] = "open";
    const dock = document.querySelector<HTMLElement>(DOCK);
    const measure = (): void => {
      const box = dock?.getBoundingClientRect();
      setPlace(box && box.width ? { left: box.left, top: box.top, width: box.width, height: box.height } : null);
    };
    measure();
    const observer = dock ? new ResizeObserver(measure) : null;
    if (dock) observer?.observe(dock);
    window.addEventListener("resize", measure);
    return () => {
      delete document.body.dataset["evidenceBar"];
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return createPortal(
    <div className="v33-evidence-bar" role="toolbar" aria-label="Evidence" data-placed={place ? "dock" : "edge"}
      style={place ? { left: place.left, top: place.top, width: place.width, height: place.height } : undefined}>
      <button type="button" className="v33-evidence-bar-person" onClick={onPerson}><Icon name="agent" />{name}</button>
      <b>{moment}</b>
      <button type="button" className="v33-evidence-bar-go" data-v33-decision={action.id} onClick={action.run}>
        <Icon name={action.icon} />{action.label}
      </button>
    </div>,
    document.body,
  );
}

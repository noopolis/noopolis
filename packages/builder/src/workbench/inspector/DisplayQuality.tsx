// The display quality setting: automatic (the machine's tier) or a fixed tier, saved for this browser.
import * as React from "react";
import { qualityChoice, setQualityChoice, type QualityChoice } from "../../worlds/contract/index.ts";
import { Kicker } from "../shared/index.ts";

const qualityOptions: readonly { id: QualityChoice; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Balanced" },
  { id: "high", label: "High" },
  { id: "auto", label: "Auto" },
];

export function DisplayQuality(): React.JSX.Element {
  const [choice, setChoice] = React.useState<QualityChoice>(() => qualityChoice());

  React.useEffect(() => {
    const sync = (): void => setChoice(qualityChoice());
    window.addEventListener("noopolis-quality", sync);
    return () => window.removeEventListener("noopolis-quality", sync);
  }, []);

  function select(next: QualityChoice): void {
    if (next === choice) return;
    setChoice(next);
    setQualityChoice(next);
    window.dispatchEvent(new CustomEvent("noopolis-quality"));
  }

  return (
    <section className="sim-card sim-quality-card">
      <div className="sim-card-head">
        <Kicker>Display quality</Kicker>
      </div>
      <div className="sim-segmented" role="radiogroup" aria-label="Display quality">
        {qualityOptions.map((option) => {
          const active = choice === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={"sim-segment" + (active ? " is-active" : "")}
              onClick={() => select(option.id)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <p className="sim-card-note">Visual detail in this browser. The simulation runs the same at every level.</p>
    </section>
  );
}

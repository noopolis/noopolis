// The display quality setting: automatic (the machine's tier) or a fixed tier, saved for this browser.
import * as React from "react";
import { SelectField } from "../../ui/components.ts";
import { qualityChoice, qualityChoices, setQualityChoice, type QualityChoice } from "../../worlds/contract/index.ts";

const isChoice = (value: string): value is QualityChoice => qualityChoices.some((choice) => choice.id === value);

export function DisplayQuality(): React.JSX.Element {
  return (
    <section>
      <SelectField title="Display quality" name="quality" value={qualityChoice()} choices={qualityChoices.map(({ id, label }) => [id, label])}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (!isChoice(value)) return;
          setQualityChoice(value);
          window.dispatchEvent(new CustomEvent("noopolis-quality"));
        }} />
      <small>Detail, weather and resolution in this browser. The simulation runs the same at every level.</small>
    </section>
  );
}

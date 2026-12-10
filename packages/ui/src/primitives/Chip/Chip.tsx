import * as React from "react";

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  // The chosen one of a row of chips.
  selected?: boolean | undefined;
  // "warm" draws a call to act (a jump); "live" the way back to now. Without one the chip is neutral.
  tone?: "warm" | "live" | undefined;
}

// A small pill button for a row of quick choices (a speed, a preset time, a trends toggle). A plain DOM view that
// cannot render React writes the same classes: ds-chip, plus is-selected, tone-warm or tone-live.
export function Chip({ selected, tone, className, type = "button", ...button }: ChipProps): React.JSX.Element {
  const classes = ["ds-chip", selected ? "is-selected" : "", tone ? "tone-" + tone : "", className ?? ""].filter(Boolean).join(" ");
  return <button type={type} className={classes} {...button} />;
}

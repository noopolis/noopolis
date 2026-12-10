import * as React from "react";

export type ChipTone = "neutral" | "brand" | "blue" | "coral" | "green" | "gold" | "strong";

interface ChipLook {
  tone?: ChipTone | undefined;
  // Code and names the app shows as typed (a variable, a figure) read in the mono face.
  mono?: boolean | undefined;
  className?: string | undefined;
}

export interface ChipProps extends ChipLook, Omit<React.HTMLAttributes<HTMLSpanElement>, "className"> {}

const classes = ({ tone = "neutral", mono, className }: ChipLook): string =>
  "ds-chip is-" + tone + (mono ? " is-mono" : "") + (className ? " " + className : "");

/** A small rounded label: a status, a tag, a figure. Not clickable; see ChipButton. */
export function Chip({ tone, mono, className, ...span }: ChipProps): React.JSX.Element {
  return <span className={classes({ tone, mono, className })} {...span} />;
}

export interface ChipButtonProps extends ChipLook, Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className"> {}

/** A chip you can press: a ready choice such as a match or a preset. */
export function ChipButton({ tone, mono, className, type = "button", ...button }: ChipButtonProps): React.JSX.Element {
  return <button type={type} className={classes({ tone, mono, className }) + " is-button"} {...button} />;
}

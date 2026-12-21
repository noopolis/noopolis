import * as React from "react";
import { Icon } from "../../icons/Icon.tsx";

export type NumberInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">;

// A number field between a minus and a plus button. The field keeps the keyboard (arrows step, typing replaces);
// the buttons step it the same way and tell React through a real input event, so controlled and uncontrolled
// fields both work and forms still read the input by its name. The field comes first, so a wrapping label names
// it rather than a button; CSS puts the minus before it. The buttons are a pointer shortcut for what the arrow keys
// already do on the field, so assistive technology skips them.
export function NumberInput({ className, disabled, ...input }: NumberInputProps): React.JSX.Element {
  const ref = React.useRef<HTMLInputElement>(null);
  const step = (up: boolean): void => {
    const field = ref.current;
    if (!field || field.disabled || field.readOnly) return;
    const before = field.value;
    if (field.value === "") field.value = String(field.min !== "" ? field.min : 0);
    else if (field.step === "any") field.value = String(clamp(Number(field.value) + (up ? 1 : -1), field));
    else if (up) field.stepUp();
    else field.stepDown();
    if (field.value !== before) field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return (
    <span className={"ds-number" + (className ? " " + className : "")} data-disabled={disabled || undefined}>
      <input ref={ref} type="number" disabled={disabled} {...input} />
      <button type="button" tabIndex={-1} aria-hidden="true" title="Decrease" disabled={disabled} onClick={() => step(false)}><Icon name="minus" /></button>
      <button type="button" tabIndex={-1} aria-hidden="true" title="Increase" disabled={disabled} onClick={() => step(true)}><Icon name="plus" /></button>
    </span>
  );
}

// One whole unit up or down for a field with no fixed step, kept inside its bounds.
function clamp(value: number, field: HTMLInputElement): number {
  const min = field.min === "" ? -Infinity : Number(field.min), max = field.max === "" ? Infinity : Number(field.max);
  return Math.min(max, Math.max(min, Math.round(value * 10) / 10));
}

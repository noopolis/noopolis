// Pill toggle switch built on Base UI Switch, styled with central design tokens.
import * as React from "react";
import { Switch } from "@base-ui/react/switch";

export interface ToggleSwitchProps {
  label: string;
  description?: string | undefined;
  name?: string | undefined;
  checked: boolean;
  disabled?: boolean | undefined;
  onCheckedChange: (checked: boolean) => void;
}

export function ToggleSwitch({
  label,
  description,
  name,
  checked,
  disabled = false,
  onCheckedChange,
}: ToggleSwitchProps): React.JSX.Element {
  const id = React.useId();
  return (
    <label className={"ui-switch-row" + (disabled ? " is-disabled" : "")} htmlFor={id}>
      <span className="ui-switch-copy">
        <span className="ui-switch-label">{label}</span>
        {description && <small className="ui-switch-desc">{description}</small>}
      </span>
      <Switch.Root
        id={id}
        name={name}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        className="ui-switch"
        aria-label={label}
      >
        <Switch.Thumb className="ui-switch-thumb" />
      </Switch.Root>
    </label>
  );
}

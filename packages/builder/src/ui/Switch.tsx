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
  /** Only the switch, for a row that shows the label itself (SettingsRow); `id` ties that label to it. */
  bare?: boolean | undefined;
  id?: string | undefined;
}

export function ToggleSwitch({
  label,
  description,
  name,
  checked,
  disabled = false,
  onCheckedChange,
  bare = false,
  id: given,
}: ToggleSwitchProps): React.JSX.Element {
  const own = React.useId();
  const id = given ?? own;
  const control = (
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
  );
  if (bare) return control;
  return (
    <label className={"ui-switch-row" + (disabled ? " is-disabled" : "")} htmlFor={id}>
      <span className="ui-switch-copy">
        <span className="ui-switch-label">{label}</span>
        {description && <small className="ui-switch-desc">{description}</small>}
      </span>
      {control}
    </label>
  );
}

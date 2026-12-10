// Token-styled dropdown menu built on Base UI Menu: portal-rendered with collision flipping,
// keyboard navigation, selected state, and an optional footer action.
import * as React from "react";
import { Menu } from "@base-ui/react/menu";
import type { IconName } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";

export interface DropdownOption {
  value: string;
  label: string;
  icon?: IconName | undefined;
  meta?: string | undefined;
}

export interface DropdownAction {
  label: string;
  icon?: IconName | undefined;
  onSelect: () => void;
}

export interface DropdownProps {
  label: string;
  value: string;
  placeholder?: string | undefined;
  options: readonly DropdownOption[];
  onChange: (value: string) => void;
  action?: DropdownAction | undefined;
  className?: string | undefined;
}

export function Dropdown({
  label, value, placeholder = "Choose…", options, onChange, action, className = "",
}: DropdownProps): React.JSX.Element {
  const current = options.find((opt) => opt.value === value);

  return (
    <Menu.Root>
      <div className={"ui-dropdown " + className}>
        <Menu.Trigger className="ui-dropdown-trigger" aria-label={label}>
          {current?.icon && <Icon name={current.icon} />}
          <span className={"t-clip" + (current ? "" : " is-placeholder")}>{current?.label ?? placeholder}</span>
          <Icon name="down" />
        </Menu.Trigger>
      </div>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="start" className="ui-dropdown-positioner">
          <Menu.Popup className="ui-dropdown-menu" aria-label={label}>
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <Menu.Item
                  key={opt.value}
                  className={"ui-dropdown-option" + (active ? " is-selected" : "")}
                  onClick={() => onChange(opt.value)}
                >
                  {opt.icon && <Icon name={opt.icon} />}
                  <span className="t-clip">{opt.label}</span>
                  {opt.meta && <small>{opt.meta}</small>}
                  {active && <Icon name="check" />}
                </Menu.Item>
              );
            })}
            {action && (
              <>
                <Menu.Separator className="ui-dropdown-sep" />
                <Menu.Item className="ui-dropdown-option ui-dropdown-action" onClick={action.onSelect}>
                  {action.icon && <Icon name={action.icon} />}
                  <span>{action.label}</span>
                </Menu.Item>
              </>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

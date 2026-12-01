// Custom token-styled dropdown menu primitive: replaces native <select> popups with an accessible
// popover listbox and optional footer action (e.g. "Import library...").
import * as React from "react";
import type { IconName } from "./index.ts";
import { Icon } from "./Icon.tsx";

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
  const [open, setOpen] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const current = options.find((opt) => opt.value === value);

  React.useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent): void {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function pick(next: string): void {
    setOpen(false);
    onChange(next);
    trigger.current?.focus();
  }

  return (
    <div ref={root} className={"ui-dropdown " + className} data-open={open ? "true" : "false"}>
      <button
        ref={trigger}
        type="button"
        className="ui-dropdown-trigger"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        {current?.icon && <Icon name={current.icon} />}
        <span className={"t-clip" + (current ? "" : " is-placeholder")}>{current?.label ?? placeholder}</span>
        <Icon name="down" />
      </button>
      {open && (
        <div className="ui-dropdown-menu" role="listbox" aria-label={label}>
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                className={"ui-dropdown-option" + (active ? " is-selected" : "")}
                onClick={() => pick(opt.value)}
              >
                {opt.icon && <Icon name={opt.icon} />}
                <span className="t-clip">{opt.label}</span>
                {opt.meta && <small>{opt.meta}</small>}
                {active && <Icon name="check" />}
              </button>
            );
          })}
          {action && (
            <>
              <hr className="ui-dropdown-sep" />
              <button
                type="button"
                className="ui-dropdown-option ui-dropdown-action"
                onClick={() => {
                  setOpen(false);
                  action.onSelect();
                }}
              >
                {action.icon && <Icon name={action.icon} />}
                <span>{action.label}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

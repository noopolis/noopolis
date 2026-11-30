import * as React from "react";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";

export interface ActionProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "id"> {
  // The workspace action a click sends, read from data-action by the page's click handler.
  action: string;
  id?: string;
  icon?: IconName;
  label: string;
  // Show the icon only and name the button with its label.
  only?: boolean;
}

// A button that sends one workspace action.
export function Action({ action, id = "", icon, label, only, className = "", ...props }: ActionProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={className + (only ? " icon-btn" : "")}
      data-action={action}
      data-id={id}
      aria-label={only ? label : undefined}
      title={only ? label : undefined}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {!only && label}
    </button>
  );
}

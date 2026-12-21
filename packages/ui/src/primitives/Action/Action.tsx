import * as React from "react";
import { CanvasIcon, Icon } from "../../icons/Icon.tsx";
import type { IconName } from "../../icons/index.ts";

export interface ActionProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "id"> {
  // The workspace action a click sends, read from data-action by the page's click handler.
  action: string;
  id?: string;
  icon?: IconName;
  label: string;
  // Show the icon only and name the button with its label.
  only?: boolean;
  // Paint the icon on a canvas, as panes ported from string markup did.
  canvas?: boolean;
}

// A button that sends one workspace action.
export function Action({ action, id = "", icon, label, only, canvas, className = "", ...props }: ActionProps): React.JSX.Element {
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
      {icon && (canvas ? <CanvasIcon name={icon} /> : <Icon name={icon} />)}
      {!only && label}
    </button>
  );
}

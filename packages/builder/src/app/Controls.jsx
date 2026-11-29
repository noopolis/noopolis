import * as React from "react";
import { iconPaths } from "../core/index.js";

export function Icon({ name }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}

export function Action({ action, id = "", icon, label, only, className = "", ...props }) {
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

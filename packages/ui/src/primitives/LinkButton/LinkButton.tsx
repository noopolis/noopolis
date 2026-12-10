import * as React from "react";
import type { IconName } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";

export interface LinkButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: IconName;
}

// A quiet text button in the accent colour, for Add, Edit and Remove beside a title or row.
export function LinkButton({ icon, children, className, type = "button", ...button }: LinkButtonProps): React.JSX.Element {
  return (
    <button type={type} className={"ds-link" + (className ? " " + className : "")} {...button}>
      {icon && <Icon name={icon} />}{children}
    </button>
  );
}

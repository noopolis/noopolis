import * as React from "react";
import type { IconName } from "../../icons/index.ts";
export interface LinkButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    icon?: IconName;
}
export declare function LinkButton({ icon, children, className, type, ...button }: LinkButtonProps): React.JSX.Element;

import * as React from "react";
import type { IconName } from "../../icons/index.ts";
export interface ActionProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "id"> {
    action: string;
    id?: string;
    icon?: IconName;
    label: string;
    only?: boolean;
    canvas?: boolean;
}
export declare function Action({ action, id, icon, label, only, canvas, className, ...props }: ActionProps): React.JSX.Element;

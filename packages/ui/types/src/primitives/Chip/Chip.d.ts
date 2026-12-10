import * as React from "react";
export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    selected?: boolean | undefined;
    tone?: "warm" | "live" | undefined;
}
export declare function Chip({ selected, tone, className, type, ...button }: ChipProps): React.JSX.Element;

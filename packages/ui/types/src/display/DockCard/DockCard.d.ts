import * as React from "react";
import type { IconName } from "../../icons/index.ts";
export interface DockCardProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
    art: React.ReactNode;
    title: string;
    detail?: string | undefined;
    mark?: IconName | undefined;
    wide?: boolean | undefined;
    data?: Record<string, string | undefined> | undefined;
}
export declare function DockCard({ art, title, detail, mark, wide, className, data, ...button }: DockCardProps): React.JSX.Element;

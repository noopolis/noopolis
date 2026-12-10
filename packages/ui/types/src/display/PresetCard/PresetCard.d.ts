import * as React from "react";
export interface PresetCardProps {
    as?: "article" | "button";
    className?: string | undefined;
    ariaLabel?: string | undefined;
    ariaControls?: string | undefined;
    dataAction?: string | undefined;
    dataId?: string | undefined;
    dragProps?: React.HTMLAttributes<HTMLElement> | undefined;
    cover?: React.ReactNode;
    leading?: React.ReactNode;
    title: string;
    headerEnd?: React.ReactNode;
    description?: string | undefined;
    meta?: string | undefined;
    actions?: React.ReactNode;
}
export declare function PresetCard({ as, className, ariaLabel, ariaControls, dataAction, dataId, dragProps, cover, leading, title, headerEnd, description, meta, actions, }: PresetCardProps): React.JSX.Element;

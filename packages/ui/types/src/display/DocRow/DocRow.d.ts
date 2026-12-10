import * as React from "react";
export interface DocRowProps {
    title: string;
    meta?: string;
    preview: string;
    missing: string;
    hint?: string;
    onEdit: () => void;
}
export declare function DocRow({ title, meta, preview, missing, hint, onEdit }: DocRowProps): React.JSX.Element;

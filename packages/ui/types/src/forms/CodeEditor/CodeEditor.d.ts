import * as React from "react";
import { type CodeLanguage } from "./code-highlight.ts";
export interface CodeEditorProps {
    value: string;
    onChange: (value: string) => void;
    language?: CodeLanguage | undefined;
    name?: string | undefined;
    label?: string | undefined;
    placeholder?: string | undefined;
    requireMapping?: boolean | undefined;
    minHeight?: number | undefined;
    className?: string | undefined;
}
export declare function CodeEditor({ value, onChange, language, name, label, placeholder, requireMapping, minHeight, className, }: CodeEditorProps): React.JSX.Element;

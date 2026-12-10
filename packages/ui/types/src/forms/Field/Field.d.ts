import * as React from "react";
type Control = React.InputHTMLAttributes<HTMLInputElement> & React.TextareaHTMLAttributes<HTMLTextAreaElement>;
export interface FieldProps extends Omit<Control, "value" | "defaultValue" | "title" | "maxLength"> {
    title: string;
    name: string;
    value?: string | number | null | undefined;
    area?: boolean;
    hidden?: boolean;
    maxLength?: number | null;
}
export declare function Field({ title, name, value, area, rows, maxLength, hidden, ...control }: FieldProps): React.JSX.Element;
export type Choices = readonly (readonly [value: string, label: string])[];
export interface SelectFieldProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "defaultValue" | "title"> {
    title: string;
    name: string;
    choices: Choices;
    value?: string | null | undefined;
    hidden?: boolean;
}
export declare function SelectField({ title, name, choices, value, hidden, ...control }: SelectFieldProps): React.JSX.Element;
export interface ChoiceProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "children"> {
    children: React.ReactNode;
}
export declare function Choice({ children, className, ...input }: ChoiceProps): React.JSX.Element;
export {};

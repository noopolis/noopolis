import * as React from "react";
export interface FormDialogProps {
    title: string;
    subtitle?: string | undefined;
    leading?: React.ReactNode;
    headerBottom?: React.ReactNode;
    submit: string;
    onSubmit: (data: FormData) => unknown;
    onRemove?: (() => void) | null | undefined;
    className?: string;
    noValidate?: boolean | undefined;
    children?: React.ReactNode;
}
export declare function FormDialog({ title, subtitle, leading, headerBottom, submit, onSubmit, onRemove, className, noValidate, children, }: FormDialogProps): React.JSX.Element;

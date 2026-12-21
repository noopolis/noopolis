import * as React from "react";
export type NumberInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">;
export declare function NumberInput({ className, disabled, ...input }: NumberInputProps): React.JSX.Element;

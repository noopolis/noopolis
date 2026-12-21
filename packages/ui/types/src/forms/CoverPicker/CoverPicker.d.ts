import * as React from "react";
import { type CoverPickerGroup, type CoverPickerOption } from "./cover-picker.ts";
export interface CoverPickerItem<T extends string> extends CoverPickerOption<T> {
    cover?: React.ReactNode;
}
export interface CoverPickerProps<T extends string> {
    label: string;
    value: T;
    groups: readonly CoverPickerGroup<T, CoverPickerItem<T>>[];
    onChange: (next: T) => void;
    onConfirm?: ((value: T) => void) | undefined;
    name?: string | undefined;
    searchLabel?: string | undefined;
    emptyText?: string | undefined;
    className?: string | undefined;
}
export declare function CoverPicker<T extends string>({ label, value, groups, onChange, onConfirm, name, searchLabel, emptyText, className, }: CoverPickerProps<T>): React.JSX.Element;

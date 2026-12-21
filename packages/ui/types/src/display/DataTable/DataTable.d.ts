import * as React from "react";
export interface TableColumn {
    label: string;
    /** A CSS width for the column, such as "7rem"; columns without one share the rest. */
    width?: string | undefined;
    align?: "start" | "end" | undefined;
    /** Shown to screen readers only, for an actions column. */
    hidden?: boolean | undefined;
    /** Dropped when the table is narrow (a phone); give the column's cells the class "is-optional" too. */
    optional?: boolean | undefined;
}
export interface DataTableProps {
    label: string;
    columns: readonly TableColumn[];
    toolbar?: React.ReactNode;
    /** Shown in place of the rows when there are none. */
    empty?: React.ReactNode;
    /** A line under the rows, such as "12 more; search to find them". */
    footer?: React.ReactNode;
    className?: string | undefined;
    attributes?: Record<`data-${string}`, string | number | boolean | undefined>;
    children: React.ReactNode;
}
export declare function DataTable({ label, columns, toolbar, empty, footer, className, attributes, children }: DataTableProps): React.JSX.Element;

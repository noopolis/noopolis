export interface TabFit {
    shown: number[];
    more: number[];
}
/**
 * widths: each tab's width; room: the row's inner width; gap: the space between tabs; moreWidth: the More button's
 * width. Every tab shows when all fit.
 */
export declare function fitTabs(widths: readonly number[], room: number, gap: number, moreWidth: number, current: number): TabFit;

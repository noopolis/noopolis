export type CodeTokenKind = "key" | "string" | "number" | "boolean" | "null" | "comment" | "punctuation" | "plain";
export interface CodeToken {
    kind: CodeTokenKind;
    text: string;
}
export declare const NUMBER_RE: RegExp;
export declare const YAML_BLOCK_HEADER_RE: RegExp;
export declare function pushToken(tokens: CodeToken[], kind: CodeTokenKind, text: string): void;
export declare function readQuoted(line: string, start: number, quote: string): number;
export declare function classifyScalar(raw: string): CodeTokenKind;

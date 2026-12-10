import { type CodeToken } from "./code-tokens.ts";
export type CodeLanguage = "yaml" | "json";
export interface CodeValidation {
    valid: boolean;
    empty?: boolean;
    message: string;
    line?: number | undefined;
}
export declare function tokenizeCode(code: string, language: CodeLanguage): CodeToken[][];
export declare function validateCode(code: string, language: CodeLanguage, options?: {
    requireMapping?: boolean;
}): CodeValidation;
export declare function formatCode(code: string, language: CodeLanguage): {
    ok: true;
    text: string;
} | {
    ok: false;
    error: string;
};
export declare function countCodeEntries(code: string, language: CodeLanguage): number | null;

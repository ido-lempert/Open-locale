export const HTML_COMMENT_SOURCE: string;
export const HTML_TAG_TAIL_SOURCE: string;
export const HTML_CHARACTER_REFERENCE_SOURCE: string;
export function isPairedInlineTag(name: string): boolean;
export function hasBalancedInlineTags(tokens: readonly string[]): boolean;

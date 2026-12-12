/** Keep the original whitespace, including line breaks, when joining tokens. */
export function tokenize(text: string): string[] {
  return text.match(/\s*\S+|\s+$/gu) ?? [];
}

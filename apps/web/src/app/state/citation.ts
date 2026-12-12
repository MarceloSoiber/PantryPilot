export interface Citation {
  label: string;
  url: string;
  origin: string;
}

/** Extract only the complete source block produced by the culinary answer formatter. */
export function parseAnswer(answerText: string): { body: string; citations: Citation[] } {
  const unchanged = { body: answerText, citations: [] };
  const header = /(?:\r?\n){2}Fontes consultadas:\r?\n/g;
  let last: RegExpExecArray | null = null;
  let match: RegExpExecArray | null;
  while ((match = header.exec(answerText)) !== null) last = match;
  if (!last) return unchanged;

  const sourceBlock = answerText.slice(last.index + last[0].length).trimEnd();
  if (!sourceBlock) return unchanged;
  const citations: Citation[] = [];
  const seen = new Set<string>();
  for (const line of sourceBlock.split(/\r?\n/)) {
    const source = /^-\s+(.+):\s+(\S+)\s*$/.exec(line);
    if (!source || !source[1].trim()) return unchanged;
    try {
      const url = new URL(source[2]);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return unchanged;
      if (!seen.has(url.href)) {
        citations.push({ label: source[1].trim(), url: url.href, origin: url.hostname });
        seen.add(url.href);
      }
    } catch {
      return unchanged;
    }
  }
  return { body: answerText.slice(0, last.index), citations };
}

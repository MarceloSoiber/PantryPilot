import type { GradeDocument } from '../prompts/grade.js';

// A conservative boundary: sensitive requests and generated responses receive a
// fixed message instead of potentially unsafe personalized guidance.
const sensitive = /\b(allerg\w*|alerg\w*|anaphyla\w*|anafilax\w*|cross[ -]?contamin\w*|contamina[cç][aã]o cruzada|food[ -]?poison\w*|intoxica[cç][aã]o alimentar|food safety|seguran[cç]a alimentar|raw (?:meat|chicken|fish|eggs?)|carne crua|frango cru|peixe cru|ovos? crus?|preserva[cç][aã]o|conserva[cç][aã]o de alimentos|food preservation|medical|m[eé]dic\w*|nutri[cç][aã]o cl[ií]nica|clinical nutrition)\b/iu;

const safetyMessage = 'Não posso determinar a segurança de alimentos ou garantir a ausência de alérgenos e contaminação cruzada. Em caso de dúvida, não consuma o alimento; consulte um profissional qualificado ou a autoridade sanitária local. Esta orientação não substitui aconselhamento médico ou nutricional.';
const insufficientMessage = 'A evidência disponível é insuficiente para responder com segurança a toda a pergunta.';

export function isSensitive(text: string): boolean {
  return sensitive.test(text);
}

export function formatResponse(
  question: string,
  answer: string,
  documents: readonly GradeDocument[],
  sufficient: boolean,
): string {
  const body = isSensitive(question) || isSensitive(answer) ? safetyMessage : answer.trim();
  const lines = [body || insufficientMessage];
  if (!sufficient && body !== safetyMessage) lines.push(insufficientMessage);

  const sources = new Map<string, string>();
  for (const document of documents) {
    if (!document.sourceUrl) continue;
    try {
      const url = new URL(document.sourceUrl);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
      if (!sources.has(url.href)) {
        const title = (document.sourceName ?? document.title).replace(/[\r\n]+/g, ' ').trim();
        sources.set(url.href, `${title}: ${url.href}`);
      }
    } catch {
      // Ignore invalid source URLs rather than presenting them as citations.
    }
  }
  if (sources.size > 0) lines.push(`Fontes consultadas:\n${[...sources.values()].map((source) => `- ${source}`).join('\n')}`);
  return lines.join('\n\n');
}

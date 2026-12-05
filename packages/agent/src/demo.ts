import { createAnswerNode } from './nodes/answer.js';
import { createGradeNode } from './nodes/grade.js';
import { createRetrieveNode, type EmbeddingClient } from './nodes/retrieve.js';
import { createWebSearchNode, type WebPageToStore } from './nodes/web-search.js';
import type { GradeDocument } from './prompts/grade.js';
import { createDemoWebDependencies } from './search/demo-web.js';

const topics = [
  { terms: ['grao-de-bico', 'grao de bico', 'chickpea'], label: 'grão-de-bico e tomate' },
  { terms: ['arroz', 'rice'], label: 'arroz e legumes' },
  { terms: ['tomate', 'tomato'], label: 'tomate e cebola' },
] as const;

function topicIndex(text: string): number {
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return topics.findIndex(({ terms }) => terms.some((term) => normalized.includes(term)));
}

/** Offline demonstration only: synthetic evidence and fixed, simulated model output. */
export function createDemoNodes() {
  const pages = new Map<string, WebPageToStore>();
  const embeddingClient: EmbeddingClient = {
    async embed(texts) { return texts.map((text) => [topicIndex(text)]); },
  };
  const retrieve = createRetrieveNode({
    embeddingClient,
    async searchSimilar(embedding): Promise<GradeDocument[]> {
      const topic = embedding[0] ?? -1;
      const example = topics[topic];
      if (!example) return [];
      const documents: GradeDocument[] = [{
        title: 'Exemplo sintético de demonstração',
        content: `Sugestão criativa simulada: ${example.label}.`,
        sourceName: 'Dados fictícios de demonstração',
      }];
      for (const page of pages.values()) {
        for (const document of page.documents) {
          if (document.embedding[0] === topic) documents.push({
            title: document.title,
            content: document.content,
            sourceName: 'Dados fictícios de demonstração',
          });
        }
      }
      return documents;
    },
  });
  const grade = createGradeNode({
    llmClient: { async generateObject() { return { sufficient: false, missingAspects: ['evidência culinária verificada'] }; } },
  });
  const webSearch = createWebSearchNode({
    ...createDemoWebDependencies(),
    embeddingClient,
    webSourcePolicy: { allows: (url) => new URL(url).hostname === 'demo.example.test' },
    webDocumentStore: {
      async refreshIfUnchanged({ sourceUrl, contentHash }) {
        return pages.get(sourceUrl)?.contentHash === contentHash;
      },
      async replacePage(page) { pages.set(page.sourceUrl, page); },
    },
  });
  const answer = createAnswerNode({
    llmClient: {
      async generateText({ prompt }) {
        const input: unknown = JSON.parse(prompt.slice(prompt.indexOf('\n') + 1));
        const question = typeof input === 'object' && input !== null && 'question' in input
          && typeof input.question === 'string' ? input.question : '';
        const topic = topics[topicIndex(question)];
        return `Modo demonstração: sugestão criativa simulada${topic ? ` com ${topic.label}` : ''}. Consulte uma fonte confiável para uma receita completa.`;
      },
    },
  });
  return { retrieve, grade, webSearch, answer };
}

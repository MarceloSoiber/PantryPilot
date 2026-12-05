import type { SearchProvider, SearchResult } from './types.js';

interface DemoPage {
  keywords: readonly string[];
  result: SearchResult;
  text: string;
}

// Synthetic examples for demonstrations, not actual web sources or recipes.
const pages: readonly DemoPage[] = [
  {
    keywords: ['grao-de-bico', 'grao de bico', 'chickpea'],
    result: { title: 'Exemplo sintético: grão-de-bico', snippet: 'Sugestão fictícia para demonstração.', url: 'https://demo.example.test/grao-de-bico' },
    text: 'Dado sintético de demonstração: sugestão criativa de grão-de-bico com tomate e cebola.',
  },
  {
    keywords: ['arroz', 'rice'],
    result: { title: 'Exemplo sintético: arroz', snippet: 'Sugestão fictícia para demonstração.', url: 'https://demo.example.test/arroz' },
    text: 'Dado sintético de demonstração: sugestão criativa de arroz com legumes.',
  },
  {
    keywords: ['tomate', 'tomato'],
    result: { title: 'Exemplo sintético: tomate', snippet: 'Sugestão fictícia para demonstração.', url: 'https://demo.example.test/tomate' },
    text: 'Dado sintético de demonstração: sugestão criativa de salada de tomate e cebola.',
  },
];

const generic: DemoPage = {
  keywords: [],
  result: { title: 'Exemplo sintético: culinária', snippet: 'Sugestão fictícia para demonstração.', url: 'https://demo.example.test/geral' },
  text: 'Dado sintético de demonstração: não há informação específica para esta consulta.',
};

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Supplies local-only search and page data for demonstrating the web fallback. */
export function createDemoWebDependencies(): {
  searchProvider: SearchProvider;
  fetchPageText: (url: string) => Promise<string>;
} {
  return {
    searchProvider: {
      async search(query) {
        const normalized = normalize(query);
        const matching = pages.find((page) => page.keywords.some((keyword) => normalized.includes(keyword)));
        return [{ ...(matching ?? generic).result }];
      },
    },
    async fetchPageText(url) {
      const page = [...pages, generic].find((candidate) => candidate.result.url === url);
      if (!page) throw new Error(`Unknown demo page URL: ${url}`);
      return page.text;
    },
  };
}

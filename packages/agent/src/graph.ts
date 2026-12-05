import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { GradeDocument } from './prompts/grade.js';
import type { GradeResult } from './nodes/grade.js';
import type { WebSearchState } from './nodes/web-search.js';

const State = Annotation.Root({
  question: Annotation<string>(),
  documents: Annotation<readonly GradeDocument[]>({ reducer: (_, value) => value, default: () => [] }),
  sufficient: Annotation<boolean>({ reducer: (_, value) => value, default: () => false }),
  missingAspects: Annotation<readonly string[]>({ reducer: (_, value) => value, default: () => [] }),
  iterations: Annotation<number>({ reducer: (_, value) => value, default: () => 0 }),
  finalAnswer: Annotation<string>({ reducer: (_, value) => value, default: () => '' }),
});

export interface GraphDependencies {
  retrieve: (state: { question: string }) => Promise<{ documents: readonly GradeDocument[] }>;
  grade: (state: { question: string; documents: readonly GradeDocument[] }) => Promise<GradeResult>;
  webSearch: (state: WebSearchState) => Promise<void>;
  answer: (state: { question: string; documents: readonly GradeDocument[]; sufficient: boolean }) => Promise<{ answer: string }>;
  maxWebSearches?: number;
}

/** Compose existing injectable nodes into a bounded corrective retrieval workflow. */
export function buildGraph({ retrieve, grade, webSearch, answer, maxWebSearches = 2 }: GraphDependencies) {
  if (!Number.isInteger(maxWebSearches) || maxWebSearches < 0 || maxWebSearches > 5) {
    throw new RangeError('maxWebSearches must be an integer between 0 and 5');
  }

  return new StateGraph(State)
    .addNode('retrieve', async (state) => {
      const result = await retrieve(state);
      return { documents: result.documents.length ? result.documents : state.documents };
    })
    .addNode('grade', async (state) => ({ ...await grade(state), iterations: state.iterations }))
    .addNode('webSearch', async (state) => {
      await webSearch(state);
      return { iterations: state.iterations + 1 };
    })
    .addNode('answer', async (state) => ({ finalAnswer: (await answer(state)).answer }))
    .addEdge(START, 'retrieve')
    .addEdge('retrieve', 'grade')
    .addConditionalEdges('grade', (state) =>
      state.sufficient || state.iterations >= maxWebSearches ? 'answer' : 'webSearch',
    )
    .addEdge('webSearch', 'retrieve')
    .addEdge('answer', END)
    .compile();
}

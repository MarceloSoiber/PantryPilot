import { z } from 'zod';

const documentSchema = z.object({
  title: z.string(),
  sourceName: z.string().optional(),
  sourceUrl: z.string().optional(),
});
const retrieveSchema = z.object({ documents: z.array(documentSchema) });
const gradeSchema = z.object({ sufficient: z.boolean(), missingAspects: z.array(z.string()), iterations: z.number().int().nonnegative().optional() });
const answerSchema = z.object({ answer: z.string() });

export type ChatEvent =
  | { node: 'retrieve'; documents: z.infer<typeof documentSchema>[] }
  | { node: 'grade'; sufficient: boolean; missingAspects: string[]; iterations?: number }
  | { node: 'webSearch' }
  | { node: 'answer'; answer: string };

/** Project only the fields intended for clients; never send the graph state. */
export function toChatEvents(chunk: unknown): ChatEvent[] {
  const updates = z.record(z.string(), z.unknown()).parse(chunk);
  return Object.entries(updates).map(([node, update]): ChatEvent => {
    switch (node) {
      case 'retrieve': return { node, ...retrieveSchema.parse(update) };
      case 'grade': return { node, ...gradeSchema.parse(update) };
      case 'webSearch': return { node };
      case 'answer': {
        const value = z.union([answerSchema, z.object({ finalAnswer: z.string() })]).parse(update);
        return { node, answer: 'answer' in value ? value.answer : value.finalAnswer };
      }
      default: throw new Error('Unexpected graph node');
    }
  });
}

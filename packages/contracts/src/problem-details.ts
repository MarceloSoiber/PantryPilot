import { z } from 'zod';

/** The shared application/problem+json fields returned by the API. */
export const problemDetailsSchema = z.object({
  type: z.string().min(1),
  title: z.string().min(1),
  status: z.number().int().min(100).max(599),
  detail: z.string(),
});

export type ProblemDetails = z.infer<typeof problemDetailsSchema>;

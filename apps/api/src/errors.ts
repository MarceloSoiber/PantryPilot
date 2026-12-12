import { ZodError } from 'zod';
import { CircuitOpenError } from '@pantry-pilot/agent/search/resilience';
import { problemDetailsSchema, type ProblemDetails } from '@pantry-pilot/contracts';

export class ServiceUnavailableError extends Error {}
export class RateLimitExceededError extends Error {}

export function toProblemDetails(error: unknown): ProblemDetails {
  let status = 500;
  let title = 'Internal Server Error';
  let detail = 'Não foi possível processar a solicitação.';
  if (error instanceof ZodError || (error instanceof Error && 'code' in error &&
    (error.code === 'FST_ERR_CTP_INVALID_JSON_BODY' || error.code === 'FST_ERR_CTP_EMPTY_JSON_BODY'))) {
    status = 400;
    title = 'Bad Request';
    detail = 'A solicitação é inválida.';
  } else if (error instanceof RateLimitExceededError) {
    status = 429;
    title = 'Too Many Requests';
    detail = 'Limite de solicitações excedido. Tente novamente mais tarde.';
  } else if (error instanceof CircuitOpenError || error instanceof ServiceUnavailableError) {
    status = 503;
    title = 'Service Unavailable';
    detail = 'O serviço está temporariamente indisponível.';
  }
  return problemDetailsSchema.parse({ type: 'about:blank', title, status, detail });
}

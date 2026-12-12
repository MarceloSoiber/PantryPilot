import { CallbackHandler } from '@langfuse/langchain';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';

/** Initialize once per process, after loading its environment. */
export function initializeTracing(environment: NodeJS.ProcessEnv = process.env) {
  const publicKey = environment.LANGFUSE_PUBLIC_KEY?.trim();
  const secretKey = environment.LANGFUSE_SECRET_KEY?.trim();
  if (!publicKey || !secretKey) return undefined;

  try {
    const processor = new LangfuseSpanProcessor({
      publicKey,
      secretKey,
      ...(environment.LANGFUSE_BASE_URL?.trim() ? { baseUrl: environment.LANGFUSE_BASE_URL.trim() } : {}),
    });
    const provider = new NodeTracerProvider({ spanProcessors: [processor] });
    provider.register();
    return {
      createCallbacks: () => {
        try { return [new CallbackHandler()]; } catch { return undefined; }
      },
      shutdown: async () => { try { await provider.shutdown(); } catch { /* telemetry must not block shutdown */ } },
    };
  } catch {
    // An observability configuration error must not prevent the application from starting.
    return undefined;
  }
}

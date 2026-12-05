# Chat: eventos SSE

`POST /api/chat` recebe JSON `{ "question": "..." }`. A pergunta deve conter
de 1 a 4000 caracteres após remover espaços nas extremidades; campos adicionais
são rejeitados. Uma requisição inválida recebe HTTP 400. Sem um grafo injetado,
a rota responde HTTP 503: o servidor ainda não compõe o fluxo do agente.

Com um grafo disponível, a resposta usa `text/event-stream`. Cada etapa concluída
é enviada como `event: node`, com JSON no campo `data`:

- `retrieve`: `node` e `documents` (título e, quando disponíveis, nome e URL da fonte).
- `grade`: `node`, `sufficient`, `missingAspects` e `iterations` quando disponível.
- `webSearch`: apenas `node`.
- `answer`: `node` e `answer`, com a resposta completa já formatada pelo nó.

Uma falha após o início da resposta produz `event: error` com uma mensagem
genérica e encerra o fluxo. Não há evento por token. O cliente deve tratar o
fechamento sem uma resposta `answer` como execução incompleta.

O grafo é responsável por chamar o nó de resposta e aplicar seus guardrails antes
de emitir `answer`. O filtro atual é baseado em termos e não cobre todas as
formas de expressar riscos culinários; o SSE não aumenta essa cobertura.

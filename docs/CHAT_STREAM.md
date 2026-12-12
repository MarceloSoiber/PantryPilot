# Chat: eventos SSE

`POST /api/chat` recebe JSON `{ "question": "..." }`. A pergunta deve conter
de 1 a 4000 caracteres após remover espaços nas extremidades; campos adicionais
são rejeitados. Uma requisição inválida recebe HTTP 400. O servidor compõe um
grafo LangGraph; se a rota for construída sem grafo, responde HTTP 503.
Erros HTTP antes do streaming usam `application/problem+json`, com `type`,
`title`, `status` e `detail`; validação retorna 400, indisponibilidade 503 e
falhas inesperadas 500 sem detalhes internos. O formato segue RFC 9457, que
atualiza a RFC 7807.

Com um grafo disponível, a resposta usa `text/event-stream`. Cada etapa concluída
é enviada como `event: node`, com JSON no campo `data`:

- `retrieve`: `node` e `documents` (título e, quando disponíveis, nome e URL da fonte).
- `grade`: `node`, `sufficient`, `missingAspects` e `iterations` quando disponível.
- `webSearch`: apenas `node`.
- `answer`: `node` e `answer`, com a resposta completa já formatada pelo nó.

Uma falha após o início da resposta produz `event: error` com uma mensagem
genérica e encerra o fluxo. Não há evento por token. O cliente deve tratar o
fechamento sem uma resposta `answer` como execução incompleta.

No frontend, `ChatService.ask(question)` consome o fluxo e entrega os eventos
como gerador assíncrono. A mensagem do evento de erro é lançada ao consumidor;
falhas de transporte ou frames inválidos produzem uma mensagem genérica. Ao
interromper a iteração, o leitor do fluxo é cancelado e liberado.

O grafo é responsável por chamar o nó de resposta e aplicar seus guardrails antes
de emitir `answer`. O filtro atual é baseado em termos e não cobre todas as
formas de expressar riscos culinários; o SSE não aumenta essa cobertura.

O grafo executa retrieve → grade e, quando necessário, até duas buscas web antes
de responder. No modo local, a busca web está desativada enquanto não houver
uma política de fontes aprovada; a resposta informa evidência insuficiente.
No modo `DEMO_MODE=true`, usa exclusivamente dados e respostas simulados, em
memória, sem rede ou banco. Nesse modo o health indica apenas que o servidor de
demo responde; não verifica PostgreSQL nem modelos.
O seed do corpus é exclusivo do modo real e recusa a execução com `DEMO_MODE=true`.

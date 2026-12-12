# PantryPilot

> Cook more with what you already have.

PantryPilot is a portfolio project for an AI-powered cooking assistant. It will turn
available ingredients, time constraints and dietary preferences into practical recipes,
substitutions and clear preparation guidance.

The project is being designed around reliable answers: curated culinary sources,
traceable evidence, explicit creative adaptations and safety-oriented guardrails.

## API local

Pré-requisitos: Node.js 22+ e Docker Compose.

1. Copie `.env.example` para `.env` e troque a senha local.
2. Inicie o banco: `docker-compose --env-file .env up -d db`.
3. Instale as dependências: `npm install`.
4. Inicie a API: `npm run dev --workspace=@pantry-pilot/api`.
5. Consulte `GET http://localhost:3000/api/health`.

A rota executa `SELECT 1` no PostgreSQL com timeout curto. Retorna `200` e
`{"status":"ok"}` quando o banco responde, ou `503` e
um documento `application/problem+json` quando ele está indisponível, sem encerrar a API.

Para verificar o código: `npm run typecheck`, `npm test` e `npm run build`.

### Demonstração do fallback de busca

O exemplo abaixo executa o nó de busca com resultados e páginas sintéticos,
sem consultar Serper ou sites externos. Os exemplos cobrem arroz, grão-de-bico
e tomate; outras perguntas recebem uma fixture genérica. Os textos e URLs
`example.test` são fictícios e não são fontes culinárias verificadas.

Com o servidor local do LM Studio ativo e o modelo de embeddings configurado em
`.env`, execute na raiz do projeto:

```bash
DEMO_MODE=true node --import tsx apps/api/examples/web-fallback.ts "Como preparar arroz?"
```

O exemplo usa embeddings reais do LM Studio e exibe os trechos e a dimensão dos
vetores, sem gravar documentos no banco. Para consultar o provedor real, omita
`DEMO_MODE=true` e configure as credenciais de busca em `.env`. Essa é uma
demonstração isolada do nó de busca: o grafo completo, incluindo avaliação e
resposta por LLM, ainda não está conectado à rota de chat.

Os provedores reais de busca usam timeout de 10 segundos por tentativa. Por
instância, são feitas até três tentativas com espera exponencial de 250 ms e
500 ms; três buscas consecutivas esgotadas abrem o circuito por 30 segundos.
Após esse período, uma busca de teste decide se o circuito volta a aceitar
requisições. Essas tentativas também se aplicam a erros HTTP permanentes, o que
pode aumentar a latência e o número de chamadas cobradas. A fixture de demo não
usa essa camada. Os limites do circuito são locais ao processo.

Para desenvolver API e Web simultaneamente, use Node.js 22.22.3 ou superior e rode
`npm run dev`. O Angular 22 exige essa versão mínima; a imagem Docker já a inclui.

### Chat com LangGraph

Para executar o fluxo completo offline com dados sintéticos, sem PostgreSQL ou
LM Studio, inicie a API a partir da raiz:

```bash
DEMO_MODE=true npm run dev --workspace=@pantry-pilot/api
```

Envie `POST /api/chat` com `{"question":"Como preparar arroz?"}`. A resposta
é uma sequência de eventos SSE, incluindo a resposta simulada e o aviso de
evidência insuficiente. Neste modo o health verifica apenas o próprio servidor.

Para usar o corpus real, configure PostgreSQL com o corpus indexado e o LM Studio
com os modelos de chat e embeddings indicados em `.env`; o modelo de chat deve
suportar saída estruturada JSON Schema. O modo local usa o corpus e não acessa
a web até que uma política de fontes seja definida. Consulte
[os eventos de chat](docs/CHAT_STREAM.md) para detalhes e limitações.

### Servidor MCP

O servidor MCP local expõe a ferramenta `perguntar` pelo transporte stdio.
Ela usa o mesmo grafo e guardrails do chat; os dados de demonstração são
simulados e não substituem fontes culinárias. Após `npm run build`, configure
o cliente MCP para executar `node apps/api/dist/mcp.js` a partir da raiz do
repositório. Defina `DEMO_MODE=true` no ambiente do cliente para usar a demo
offline; sem essa opção, configure o PostgreSQL e o LM Studio como no chat.
O modo real não consulta a web enquanto não houver política de fontes aprovada.

O MCP também está disponível em Streamable HTTP stateless: `POST /api/mcp`
na API existente ou `POST /mcp` no servidor standalone. Para iniciar o
standalone em modo demo após o build:

```bash
DEMO_MODE=true node apps/api/dist/mcp-http.js
```

Ele escuta em `127.0.0.1:3100`; `MCP_HTTP_PORT` altera a porta. Ambos aceitam
`POST` e retornam 405 para `GET` e `DELETE`. O gateway compartilha o proxy
`/api` do Angular e não adiciona CORS. Os servidores validam Host e Origin e
foram projetados para acesso local; não há autenticação para exposição remota.
O host padrão da API local é `127.0.0.1`; o container escuta na rede interna e
o Compose mantém as portas publicadas apenas no loopback do host.

## Integração contínua

O workflow [CI](.github/workflows/ci.yml) roda em todo pull request e em pushes para
`main`. Ele instala as dependências, executa typecheck e testes, gera os builds e
valida as imagens Docker. Não contém deploy, credenciais ou integrações de cloud.

Para executar o teste de ponta a ponta do chat, use Node.js 22.22.3 ou superior e
instale o Chromium do Playwright uma vez:

```bash
npx playwright install chromium
npm run test:e2e --workspace=@pantry-pilot/web
```

O teste inicia API em modo demo e frontend em portas locais isoladas (3311 e 4311).
Ele não usa banco, LM Studio nem rede externa. Os dados e as buscas da demo são
simulados e não devem ser apresentados como fontes culinárias verificadas.

### Stack local em containers

`docker-compose --env-file .env up --build` sobe Postgres + pgvector, API e Web.
O Web fica em `http://localhost:4200` e encaminha `/api` para a API. O banco desta
composição é efêmero: não há volume declarado e seus dados são descartados quando o
container é removido. Ele é exclusivo para desenvolvimento local, nunca Cloud SQL.

Para desenvolvimento com atualização automática do frontend e reinício da API ao
editar o código, use a configuração adicional:

```bash
docker-compose --env-file .env -f docker-compose.yml -f docker-compose.dev.yml up --build
```

O frontend permanece em `http://localhost:4200` e usa o proxy para a API na rede
dos containers. A primeira inicialização instala dependências na imagem; ao alterar
`package.json` ou o lockfile, reconstrua as imagens com `--build`. O banco continua
efêmero: recriar ou remover seu container pode descartar os dados existentes.

No Compose de desenvolvimento, a API acessa o LM Studio no host por
`http://host.docker.internal:1234/v1`. O servidor do LM Studio deve aceitar
conexões do container. `LM_STUDIO_DOCKER_BASE_URL` permite definir outro endereço;
`LM_STUDIO_CHAT_MODEL` e `LM_STUDIO_EMBEDDING_MODEL` selecionam os modelos. Configure
o identificador de um modelo de chat disponível no LM Studio em `LM_STUDIO_CHAT_MODEL`.
Após mudar essas variáveis, recrie a API para aplicar a configuração.

### Observabilidade com Langfuse

A instrumentação é opcional e cobre o chat e o MCP (stdio e HTTP). Para ativá-la,
preencha `LANGFUSE_PUBLIC_KEY` e `LANGFUSE_SECRET_KEY` no `.env` e confira
`LANGFUSE_BASE_URL` para a região do seu projeto. Sem as duas chaves, a aplicação
funciona sem registrar traces. O Compose repassa essas variáveis para a API.

Quando ativada, a integração envia dados das execuções do grafo ao Langfuse,
incluindo possíveis perguntas, respostas e contexto recuperado. Não use dados
sensíveis sem antes avaliar a política de retenção e acesso do seu projeto Langfuse.
As chaves devem permanecer fora do Git. A exportação é assíncrona; encerramentos
abruptos podem perder traces pendentes.

As chamadas ao modelo local também alimentam os contadores Prometheus
`llm_tokens_total` e `llm_cost_usd_total` em um registro próprio de cada processo.
São contabilizados apenas tokens informados pelo modelo. A tabela de preços está
vazia por padrão: modelos sem preço registrado geram um aviso e custo zero, que
não representa o custo de infraestrutura local. O registro ainda não é exposto
por uma rota HTTP para coleta pelo Prometheus.

### Limites locais

A API limita por padrão cada endereço de origem a 100 requisições por 60.000 ms;
`RATE_LIMIT_MAX` e `RATE_LIMIT_WINDOW` ajustam esses valores. `/api/health` fica
fora do limite. O orçamento `DAILY_TOKEN_BUDGET` começa em 100.000 tokens por
dia UTC e bloqueia novas chamadas ao chat com HTTP 429 quando atingido. Ambos
os limites usam memória de cada processo e são perdidos ao reiniciar. O orçamento
contabiliza apenas uso informado pelo modelo ao terminar cada chamada; chamadas
simultâneas ou já iniciadas podem ultrapassá-lo. O uso do MCP no mesmo processo
conta no orçamento, mas a verificação de admissão é feita apenas no chat.
Atrás do proxy, vários clientes podem compartilhar o endereço observado pela API.

## Project status

Architecture and product discovery are in progress. The repository already contains a
licensed seed corpus and a framework-neutral project foundation; the application stack
will be selected before implementation begins. The first version will focus on quick
pantry recipes and transparent ingredient substitutions.

## Documentation

- [Project map](docs/PROJECT_MAP.md)
- [Foundation guide](docs/FOUNDATION.md)
- [Engineering and course references](docs/PROJECT_REFERENCES.md)

## Inspiration

The engineering approach is informed by the *AI Researcher* capstone from the UNIPDS
AI-Native Engineering program, adapted to the culinary domain.

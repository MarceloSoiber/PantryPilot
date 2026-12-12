# PantryPilot

> Cook more with what you already have.

> **Disclaimer:** PantryPilot provides cooking suggestions and does not replace
> medical, nutritional, or food safety advice. For allergies or concerns about food
> storage or handling, consult appropriate sources and professionals. The system
> cannot guarantee the absence of allergens or cross-contamination.

PantryPilot is a portfolio project: a cooking assistant that draws on a corpus of
recipes and techniques to answer questions about ingredients, preparation, and
substitutions. It uses Angular, Fastify, LangGraph, PostgreSQL with pgvector, and
local models through LM Studio. An offline demo mode uses synthetic data.

<img width="1901" height="650" alt="Screenshot From 2026-12-12 15-09-23" src="https://github.com/user-attachments/assets/6a4398f0-7611-4e55-9abf-9d643d842102" />

## Current architecture

```mermaid
flowchart LR
    user["Person in browser"] --> web["Angular / Web"]
    web -->|"Proxy /api"| api["Fastify API"]
    mcpClient["MCP client"] -->|"HTTP /api/mcp"| api
    mcpClient -->|"stdio or local HTTP"| standalone["Standalone MCP"]
    api --> agentGraph["LangGraph agent"]
    standalone --> agentGraph
    agentGraph --> db[("PostgreSQL + pgvector")]
    agentGraph --> models["Local LM Studio: chat and embeddings"]
    api -. "optional traces" .-> langfuse["Langfuse Cloud"]
    standalone -. "optional traces" .-> langfuse
```

The standalone MCP transports run in separate processes with their own graph
instances. Local Compose publishes the web app, API, and database on the host's
loopback interface. No Google Cloud infrastructure is configured in this repository.

## Agent graph

```mermaid
flowchart TB
    start(["Start"]) --> agentGraph["Retrieve evidence"]
    agentGraph --> grade["Evaluate coverage"]
    grade --> decision{"Sufficient evidence or search limit reached?"}
    decision -->|"Yes"| answer["Generate answer and warnings"]
    answer --> finish(["End"])
    decision -->|"No"| search["Supplementary search"]
    search --> agentGraph
```

The generic graph bounds search attempts. In the current local composition, the
limit is zero: web search is disabled until an approved source policy is in place.
When evidence is insufficient, the agent states this limitation in its answer.

## Current pipeline

```mermaid
flowchart LR
    change["Pull request or push to main"] --> checkout["Checkout"]
    checkout --> setup["Node.js 22.22.3 and npm ci"]
    setup --> types["Typecheck"]
    types --> tests["Tests"]
    tests --> build["Build applications"]
    build --> compose["Validate Compose configuration"]
    compose --> images["Build API and Web images"]
```

The workflow checks the project and builds images; it does not publish or deploy
services. Deployment and a canary strategy have not been implemented.

## Local API

Prerequisites: Node.js 22+ and Docker Compose.

1. Copy `.env.example` to `.env` and change the local password.
2. Start the database: `docker-compose --env-file .env up -d db`.
3. Install dependencies: `npm install`.
4. Start the API: `npm run dev --workspace=@pantry-pilot/api`.
5. Request `GET http://localhost:3000/api/health`.

The endpoint runs `SELECT 1` against PostgreSQL with a short timeout. It returns
`200` and `{"status":"ok"}` when the database responds, or `503` with an
`application/problem+json` document when it is unavailable, without stopping the API.

To check the code, run `npm run typecheck`, `npm test`, and `npm run build`.

### Search fallback demonstration

The example below runs the search node with synthetic results and pages, without
querying Serper or external websites. The examples cover rice, chickpeas, and
tomatoes; other questions use a generic fixture. The text and `example.test` URLs
are fictional and are not verified culinary sources.

With the local LM Studio server running and the embedding model configured in
`.env`, run this from the project root:

```bash
DEMO_MODE=true node --import tsx apps/api/examples/web-fallback.ts "Como preparar arroz?"
```

The example uses real LM Studio embeddings and displays the excerpts and vector
dimensions without writing documents to the database. To query the real provider,
omit `DEMO_MODE=true` and configure search credentials in `.env`. This is an
isolated demonstration of the search node: the real chat composition keeps web
search disabled, although the complete graph is connected to the chat route.

Real search providers use a 10-second timeout per attempt. Each instance makes up
to three attempts with exponential waits of 250 ms and 500 ms; three consecutive
exhausted searches open the circuit for 30 seconds. After that, a test search
decides whether the circuit accepts requests again. These retries also apply to
permanent HTTP errors, which can increase latency and the number of billable calls.
The demo fixture does not use this layer. Circuit limits are local to each process.

To develop the API and web app together, use Node.js 22.22.3 or later and run
`npm run dev`. Angular 22 requires this minimum version; the Docker image includes it.

### Chat with LangGraph

To run the complete flow offline with synthetic data, without PostgreSQL or
LM Studio, start the API from the project root:

```bash
DEMO_MODE=true npm run dev --workspace=@pantry-pilot/api
```

Send `POST /api/chat` with `{"question":"Como preparar arroz?"}`. The response is
a sequence of SSE events, including a simulated answer and an insufficient-evidence
warning. The assistant is configured to answer in Brazilian Portuguese. In this
mode the health endpoint checks only the server itself.

To use the real corpus, configure PostgreSQL with the indexed corpus and LM Studio
with the chat and embedding models specified in `.env`; the chat model must support
structured JSON Schema output. Local mode uses the corpus and does not access the
web until a source policy is defined. See the [chat events](docs/CHAT_STREAM.md)
for details and limitations.

### MCP server

The local MCP server exposes the `perguntar` tool over stdio. It uses the same
graph and guardrails as chat; demo data is simulated and does not replace culinary
sources. After `npm run build`, configure the MCP client to run
`node apps/api/dist/mcp.js` from the repository root. Set `DEMO_MODE=true` in the
client's environment for the offline demo; otherwise, configure PostgreSQL and LM
Studio as for chat. Real mode does not query the web without an approved source policy.

MCP is also available over stateless Streamable HTTP: `POST /api/mcp` on the
existing API or `POST /mcp` on the standalone server. To start the standalone
server in demo mode after building:

```bash
DEMO_MODE=true node apps/api/dist/mcp-http.js
```

It listens on `127.0.0.1:3100`; `MCP_HTTP_PORT` changes the port. Both endpoints
accept `POST` and return 405 for `GET` and `DELETE`. The gateway shares Angular's
`/api` proxy and does not add CORS. The servers validate Host and Origin and are
designed for local access; they do not provide authentication for remote exposure.
The local API defaults to `127.0.0.1`; the container listens on its internal network,
and Compose publishes ports only on the host's loopback interface.

## Continuous integration

The [CI workflow](.github/workflows/ci.yml) runs on every pull request and push to
`main`. It installs dependencies, runs typechecking and tests, builds the applications,
and validates Docker images. It does not include deployment, credentials, or cloud
integrations.

To run the end-to-end chat test, use Node.js 22.22.3 or later and install
Playwright's Chromium once:

```bash
npx playwright install chromium
npm run test:e2e --workspace=@pantry-pilot/web
```

The test starts the API in demo mode and the frontend on isolated local ports
(3311 and 4311). It does not use a database, LM Studio, or an external network.
Demo data and searches are simulated and must not be presented as verified
culinary sources.

### Local container stack

`docker-compose --env-file .env up --build` starts PostgreSQL with pgvector, the
API, and the web app. The web app is available at `http://localhost:4200` and
forwards `/api` to the API. This database is ephemeral: no volume is declared,
and its data is discarded when the container is removed. It is exclusively for
local development, never Cloud SQL.

For development with automatic frontend updates and API restarts when code changes,
use the additional configuration:

```bash
docker-compose --env-file .env -f docker-compose.yml -f docker-compose.dev.yml up --build
```

The frontend remains at `http://localhost:4200` and uses the proxy to reach the API
on the container network. The first startup installs dependencies in the image; when
changing `package.json` or the lockfile, rebuild the images with `--build`. The
database remains ephemeral: recreating or removing its container can discard data.

In development Compose, the API accesses LM Studio on the host at
`http://host.docker.internal:1234/v1`. The LM Studio server must accept connections
from the container. `LM_STUDIO_DOCKER_BASE_URL` sets another address;
`LM_STUDIO_CHAT_MODEL` and `LM_STUDIO_EMBEDDING_MODEL` select the models. Set
`LM_STUDIO_CHAT_MODEL` to the identifier of a chat model available in LM Studio.
After changing these variables, recreate the API to apply the configuration.

### Langfuse observability

Instrumentation is optional and covers chat and MCP (stdio and HTTP). To enable it,
fill in `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` in `.env` and check
`LANGFUSE_BASE_URL` for your project's region. Without both keys, the application
runs without recording traces. Compose passes these variables to the API.

When enabled, the integration sends graph execution data to Langfuse, potentially
including questions, answers, and retrieved context. Do not use sensitive data
without first reviewing your Langfuse project's retention and access policies. Keep
keys out of Git. Export is asynchronous; abrupt shutdowns can lose pending traces.

Local model calls also feed the `llm_tokens_total` and `llm_cost_usd_total`
Prometheus counters in a separate registry for each process. Only tokens reported
by the model are counted. The price table is empty by default: models without a
registered price produce a warning and zero cost, which does not represent the cost
of local infrastructure. The registry is not yet exposed through an HTTP route for
Prometheus scraping.

### Local limits

By default, the API limits each source address to 100 requests per 60,000 ms;
`RATE_LIMIT_MAX` and `RATE_LIMIT_WINDOW` adjust these values. `/api/health` is
exempt. The `DAILY_TOKEN_BUDGET` starts at 100,000 tokens per UTC day and blocks
new chat calls with HTTP 429 when reached. Both limits use per-process memory and
are lost on restart. The budget counts only usage reported by the model at the end
of each call; concurrent or already started calls can exceed it. MCP usage in the
same process counts toward the budget, but admission is checked only for chat.
Behind the proxy, multiple clients may share the address observed by the API.

## Project status

The project includes chat, a graph with a local corpus, demo mode, and MCP
transports. A web source policy, public deployment, and HTTP metrics scraping are
still pending.

## Documentation

- [Project map](docs/PROJECT_MAP.md)
- [Foundation guide](docs/FOUNDATION.md)
- [Engineering and course references](docs/PROJECT_REFERENCES.md)

## Inspiration

The engineering approach is informed by the *AI Researcher* capstone from the UNIPDS
AI-Native Engineering program, adapted to the culinary domain.

---
name: frontend-design
description: Criar ou evoluir interfaces Angular do PantryPilot preservando sua identidade culinária, padrões de chat, transparência das fontes e acessibilidade. Usar em mudanças visuais ou de interação neste projeto.
---

# Design de interface do PantryPilot

Antes de alterar a interface, consulte `apps/web/src/app/home.css`, `home.html` e `home.ts`: eles são a referência implementada. Preserve a identidade existente e adapte os exemplos das aulas ao domínio culinário; não reproduza a paleta ou regras financeiras do projeto didático. Quando a interface evoluir deliberadamente, atualize esta skill para evitar divergência.

## Identidade visual

- Use os tokens globais em `apps/web/src/styles.css`: tinta `--ink: #243127`, texto secundário `--muted: #647066`, papel `--paper: #f7f2e8`, cartão `--card: #fffdf8`, sálvia `--sage: #8ca28f`, sálvia escuro `--sage-deep: #496152`, terracota `--clay: #c95f44` e linhas `--line: #d9d3c7`. Reutilize os tokens de fontes `--font-primary`, `--font-label` e `--font-secondary`.
- Prefira Georgia para títulos e texto principal, Courier New para rótulos e ações, Arial para texto auxiliar. Mantenha a textura discreta, bordas finas e sombras deslocadas dos cartões; reserve formas arredondadas para elementos como avatar e pílulas.
- Use sálvia para etapas e informações normais, inclusive busca complementar; use terracota para destacar cuidados culinários e erros. Comunique estados também por texto ou ícone, nunca apenas pela cor. Preserve contraste e foco visível.

## Componentes do chat

- Posicione mensagens da pessoa à direita e respostas do assistente à esquerda, com avatar. Preserve quebras de linha e trate textos externos como dados, sem renderizar HTML arbitrário.
- Apresente os documentos recuperados como documentos encontrados, sem afirmar que foram citados ou usados na resposta. A pílula de fontes deve ter contorno sálvia quando fechada e preenchimento sálvia quando aberta; use `details` e `summary`. Só transforme URLs HTTP(S) válidas em links externos seguros. Não invente data, procedência ou metadados.
- Mostre no painel as etapas concluídas a partir dos eventos reais; uma etapa opcional pode não ser executada. A busca complementar é um caminho normal: mostre seu aviso em sálvia somente quando o evento `webSearch` ocorrer, sem prometer que encontrou resultados. Não infira execução a partir de cobertura insuficiente.
- O contrato atual de `docs/CHAT_STREAM.md` transmite eventos de nós concluídos e a resposta completa, não tokens nem início de nó. Não simule estados como se fossem fatos; atualize a interface apenas conforme o contrato efetivo.
- Destaque proporcionalmente o aviso informativo sobre alergias, conservação e segurança alimentar. Não prometa ausência de contaminação cruzada. Avisos visuais complementam, mas não substituem, guardrails aplicados em código.
- Mantenha o campo de pergunta rotulado e o botão de envio claramente identificável, com estado de processamento e erros compreensíveis. Evite apresentar detalhes internos como decisões exigidas da pessoa usuária.

## Verificação

Confira a interface em telas largas e estreitas, navegação por teclado, foco, textos de estado e preferência por movimento reduzido. Valide a renderização e o comportamento do chat com eventos reais ou fixtures determinísticas, incluindo fontes e busca opcional. Respeite as instruções do projeto para mudanças de contrato, dependências e infraestrutura.

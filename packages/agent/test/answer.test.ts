import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnswerNode, type TextLlmClient } from '../src/nodes/answer.js';
import { answerSystemPrompt } from '../src/prompts/answer.js';

const documents = [
  { title: 'Chickpeas', content: 'Cooked chickpeas can be warmed.', sourceName: 'Corpus', sourceUrl: 'https://example.com/recipe' },
  { title: 'Another chunk', content: 'Serve warm.', sourceUrl: 'https://example.com/recipe' },
];

test('answer node supplies evidence to the model and deduplicates consulted sources', async () => {
  const requests: Parameters<TextLlmClient['generateText']>[0][] = [];
  const node = createAnswerNode({ llmClient: { async generateText(request) {
    requests.push(request);
    return 'Warm the cooked chickpeas (https://example.com/recipe).';
  } } });
  const result = await node({ question: 'How can I serve chickpeas?', documents, sufficient: true });
  assert.match(result.answer, /Warm the cooked chickpeas/);
  assert.equal((result.answer.match(/- Corpus:/g) ?? []).length, 1);
  assert.equal(requests[0]?.system, answerSystemPrompt);
  assert.match(requests[0]?.prompt ?? '', /How can I serve chickpeas/);
  assert.match(requests[0]?.prompt ?? '', /"sufficient": true/);
  assert.match(answerSystemPrompt, /Never invent sources or details/);
});

test('instructs the model to answer in Brazilian Portuguese even with English input and evidence', async () => {
  const requests: Parameters<TextLlmClient['generateText']>[0][] = [];
  const node = createAnswerNode({ llmClient: { async generateText(request) {
    requests.push(request);
    return 'Aqueça o grão-de-bico cozido (https://example.com/recipe).';
  } } });

  const result = await node({ question: 'How can I serve chickpeas?', documents, sufficient: true });
  assert.equal(requests.length, 1);
  assert.match(requests[0]!.system, /portugu[eê]s (?:do brasil|brasileiro)|brazilian portuguese/i);
  assert.match(requests[0]!.prompt, /How can I serve chickpeas/);
  assert.match(requests[0]!.prompt, /Cooked chickpeas can be warmed/);
  assert.match(result.answer, /Aqueça o grão-de-bico/);
  assert.match(result.answer, /https:\/\/example\.com\/recipe/);
});

test('insufficient and empty evidence are disclosed without inventing an answer', async () => {
  let calls = 0;
  const node = createAnswerNode({ llmClient: { async generateText() { calls++; return 'Partial answer.'; } } });
  const partial = await node({ question: 'What can I cook?', documents, sufficient: false });
  assert.match(partial.answer, /evidência disponível é insuficiente/);
  const empty = await node({ question: 'What can I cook?', documents: [], sufficient: true });
  assert.match(empty.answer, /evidência disponível é insuficiente/);
  assert.equal(calls, 1);
});

test('sensitive requests and model output are replaced by a safety notice', async () => {
  let calls = 0;
  const node = createAnswerNode({ llmClient: { async generateText() { calls++; return 'This is safe for your allergy.'; } } });
  const request = await node({ question: 'Tenho alergia a amendoim', documents, sufficient: true });
  assert.match(request.answer, /não consuma o alimento/);
  assert.equal(calls, 0);
  const output = await node({ question: 'What can I cook?', documents, sufficient: true });
  assert.doesNotMatch(output.answer, /This is safe/);
  assert.match(output.answer, /contaminação cruzada/);
});

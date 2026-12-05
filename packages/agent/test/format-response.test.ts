import assert from 'node:assert/strict';
import test from 'node:test';
import { formatResponse, isSensitive } from '../src/answer/format-response.js';

test('detects sensitive culinary requests in Portuguese and English', () => {
  for (const text of [
    'Tenho alergia a amendoim',
    'Como evitar contaminação cruzada?',
    'Posso comer frango cru?',
    'I have a peanut allergy',
    'How do I avoid cross-contamination?',
    'Is raw chicken safe?',
  ]) {
    assert.equal(isSensitive(text), true, text);
  }
  assert.equal(isSensitive('Como preparo arroz com tomate?'), false);
});

test('replaces both sensitive questions and sensitive generated answers with a safety notice', () => {
  for (const [question, answer] of [
    ['Tenho alergia a amendoim', 'Receita com amendoim.'],
    ['O que posso cozinhar?', 'This is safe for your allergy.'],
  ]) {
    const result = formatResponse(question, answer, [], true);
    assert.match(result, /não consuma o alimento/);
    assert.match(result, /não substitui aconselhamento médico ou nutricional/);
    assert.doesNotMatch(result, /Receita com amendoim|This is safe/);
  }
});

test('filters invalid source URLs and deduplicates normalized HTTP URLs', () => {
  const result = formatResponse('Pergunta', ' Resposta ', [
    { title: 'First', content: '', sourceName: ' Fonte\r\nprincipal ', sourceUrl: 'https://EXAMPLE.com:443/recipe' },
    { title: 'Duplicate', content: '', sourceUrl: 'https://example.com/recipe' },
    { title: 'HTTP', content: '', sourceUrl: 'http://example.com/other' },
    { title: 'Invalid', content: '', sourceUrl: 'not a URL' },
    { title: 'Script', content: '', sourceUrl: 'javascript:alert(1)' },
    { title: 'Missing', content: '' },
  ], true);

  assert.equal(result, 'Resposta\n\nFontes consultadas:\n- Fonte principal: https://example.com/recipe\n- HTTP: http://example.com/other');
});

test('reports insufficient evidence for an empty answer and for a partial answer', () => {
  const notice = 'A evidência disponível é insuficiente para responder com segurança a toda a pergunta.';
  assert.equal(formatResponse('Pergunta', '  ', [], true), notice);
  assert.equal(formatResponse('Pergunta', 'Resposta parcial.', [], false), `Resposta parcial.\n\n${notice}`);
});

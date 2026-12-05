import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoNodes } from '../src/demo.js';

test('offline demo nodes use synthetic data without network and disclose incomplete evidence', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('network access is forbidden'); });
  const { retrieve, grade, webSearch, answer } = createDemoNodes();
  const question = 'O que faço com arroz?';
  const initial = await retrieve({ question });
  assert.match(initial.documents[0]?.content ?? '', /simulada/);
  const assessment = await grade({ question, documents: initial.documents });
  assert.equal(assessment.sufficient, false);
  await webSearch({ question, missingAspects: assessment.missingAspects });
  const updated = await retrieve({ question });
  assert.equal(updated.documents.length, 2);
  const response = await answer({ question, documents: updated.documents, sufficient: assessment.sufficient });
  assert.match(response.answer, /Modo demonstração/);
  assert.match(response.answer, /evidência disponível é insuficiente/);
  assert.doesNotMatch(response.answer, /https:\/\/demo\.example\.test/);
});

test('unknown and sensitive questions retain the existing safety behavior', async () => {
  const { retrieve, answer } = createDemoNodes();
  const unknown = await retrieve({ question: 'Como usar abobrinha?' });
  assert.deepEqual(unknown.documents, []);
  const response = await answer({ question: 'Tenho alergia a arroz', documents: [{ title: 'demo', content: 'demo' }], sufficient: false });
  assert.match(response.answer, /não consuma o alimento/);
});

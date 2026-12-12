import { describe, expect, it } from 'vitest';
import { parseAnswer } from './citation';

describe('parseAnswer', () => {
  it('separa as fontes consultadas do corpo e identifica a origem pela URL', () => {
    const result = parseAnswer('Refogue o tomate.\n\nFontes consultadas:\n- Acervo: técnica de preparo: https://example.com/preparo\n- Manual: http://receitas.example/arroz');
    expect(result).toEqual({
      body: 'Refogue o tomate.',
      citations: [
        { label: 'Acervo: técnica de preparo', url: 'https://example.com/preparo', origin: 'example.com' },
        { label: 'Manual', url: 'http://receitas.example/arroz', origin: 'receitas.example' },
      ],
    });
  });

  it('aceita CRLF e deduplica URLs normalizadas', () => {
    const result = parseAnswer('Resposta\r\n\r\nFontes consultadas:\r\n- Primeiro: https://EXAMPLE.com:443/receita\r\n- Outro: https://example.com/receita\r\n');
    expect(result.body).toBe('Resposta');
    expect(result.citations).toEqual([{ label: 'Primeiro', url: 'https://example.com/receita', origin: 'example.com' }]);
  });

  it.each([
    'Resposta sem fontes.',
    'Fontes consultadas:\nTexto comum, não uma lista.',
    'Fontes consultadas:\n- Receita: https://example.com/\n\nA preparação continua aqui.',
    'Resposta\n\nFontes consultadas:\n- Receita: javascript:alert(1)',
    'Resposta\n\nFontes consultadas:\n- Fonte válida: https://example.com\n- Fonte inválida: não é URL',
    'Resposta\n\nFontes consultadas:\n- : https://example.com/',
  ])('preserva o texto integral quando não existe um bloco final válido', (text) => {
    expect(parseAnswer(text)).toEqual({ body: text, citations: [] });
  });
});

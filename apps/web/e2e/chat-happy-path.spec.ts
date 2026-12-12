import { expect, test } from '@playwright/test';

test('pergunta culinária percorre a demo offline e mostra as etapas reais', async ({ page }) => {
  await page.goto('/');

  const notice = page.locator('.safety-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('contaminação cruzada');

  const question = page.getByRole('textbox', { name: 'Sua pergunta' });
  const send = page.getByRole('button', { name: 'Enviar' });
  await expect(send).toBeDisabled();
  await question.fill('Como preparar arroz?');
  await send.click();

  const reply = page.locator('.message.assistant').last();
  await expect(reply).toContainText('Modo demonstração: sugestão criativa simulada com arroz e legumes.');
  await expect(reply).toContainText('A evidência disponível é insuficiente');
  await expect(send).toBeDisabled(); // The field is empty after the response completes.
  await expect(notice).toBeVisible();
  await expect(reply.locator('.sources a')).toHaveCount(0);

  const panel = page.locator('app-graph-panel');
  const retrieve = panel.getByRole('listitem').filter({ hasText: 'Buscar no acervo' });
  const grade = panel.getByRole('listitem').filter({ hasText: 'Verificar as fontes' });
  const search = panel.getByRole('listitem').filter({ hasText: 'Complementar a busca' });
  const answer = panel.getByRole('listitem').filter({ hasText: 'Preparar a resposta' });
  await expect(retrieve).toContainText('Concluída · 3 vezes');
  await expect(grade).toContainText('Concluída · 3 vezes');
  await expect(search).toContainText('Concluída · 2 vezes');
  await expect(answer).toContainText('Concluída');
  await expect(panel.locator('.fallback-note')).toBeVisible();
});

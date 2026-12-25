// Busca sem resultado, login/cadastro para quem já entrou, termos, CEP e
// anúncios de exemplo (modo demonstração). Do teste de usabilidade de 24/12/2026.
import { test, expect } from '../support/fixtures';

test('busca sem resultado oferece limpar e outros caminhos', async ({ app, page }) => {
  await app.open('#/busca?q=scotty%20cameron%20xyz');
  const saida = page.locator('[data-no-results]');
  await expect(saida).toBeVisible();
  await expect(saida.locator('a', { hasText: 'Limpar busca e filtros' })).toHaveAttribute('href', '#/busca');
});

test('categoria com filtro sem resultado também mostra a mensagem', async ({ app, page }) => {
  await app.open('#/busca?cat=taco&q=zzzzzz');
  await expect(page.locator('#app')).toContainText('Nenhum produto encontrado');
  await expect(page.locator('[data-no-results] a', { hasText: 'Limpar busca e filtros' })).toHaveAttribute('href', '#/busca?cat=taco');
});

test('quem já entrou não vê o formulário de login nem de cadastro', async ({ app, page }) => {
  await app.loginDemo('joao');
  await app.go('#/login');
  await expect(page.locator('[data-already-logged]')).toBeVisible();
  await expect(page.locator('form[data-form="login"]')).toHaveCount(0);
  await app.go('#/cadastro');
  await expect(page.locator('[data-already-logged]')).toBeVisible();
  await expect(page.locator('form[data-form="signup"]')).toHaveCount(0);
});

test('cadastro mostra os termos e a política de privacidade', async ({ app, page }) => {
  await app.open('#/cadastro');
  const nota = page.locator('form[data-form="signup"] [data-terms-note]');
  await expect(nota.locator('a[href="termos.html"]')).toBeVisible();
  await expect(nota.locator('a[href="privacidade.html"]')).toBeVisible();
});

test('anúncio de demonstração aparece como exemplo', async ({ app, page }) => {
  await app.open('#/produto/t001');
  await expect(page.locator('[data-demo-note]')).toContainText('Anúncio de exemplo');
  await app.go('#/busca?cat=taco');
  await expect(page.locator('article.pcard .demo-tag').first()).toHaveText('Exemplo');
});

test('checkout não aceita CEP incompleto', async ({ app, page }) => {
  await app.loginDemo('joao', '/checkout/t002');
  await page.locator('button[name="dir"][value="next"]').click();
  await page.locator('input[name="fullName"]').fill('João Teste');
  await page.locator('input[name="street"]').fill('Rua Teste, 1');
  await page.locator('input[name="city"]').fill('Porto Alegre');
  const cep = page.locator('input[name="zip"]');
  await cep.fill('123');
  expect(await cep.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
  // Mesmo sem a validação do navegador, o passo não avança
  await cep.evaluate((el: HTMLInputElement) => { el.removeAttribute('pattern'); el.removeAttribute('maxlength'); });
  await page.locator('button[name="dir"][value="next"]').click();
  await expect(page.locator('#toast-root')).toContainText('Confira o CEP');
  expect(await page.evaluate(() => location.hash)).toBe('#/checkout/t002?step=2');
});

test('"Entrar com outra conta" sai e volta ao login sem apagar os dados', async ({ app, page }) => {
  await app.loginDemo('joao');
  const produtos = await app.store<number>('STORE.products.length');
  await app.go('#/login');
  await page.locator('[data-action="switch-account"]').click();
  await expect(page.locator('form[data-form="login"]')).toBeVisible();
  expect(await app.store('STORE.currentUserId')).toBeNull();
  expect(await app.store<number>('STORE.products.length')).toBe(produtos);
});

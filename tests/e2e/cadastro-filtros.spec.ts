// Cadastro de taco que se adapta ao tipo, marca "Outra", taxa no preço e
// filtros da busca (modo demonstração). Do teste de usabilidade de 24/12/2026.
import { test, expect, type Page } from '../support/fixtures';

const avancar = (page: Page) => page.locator('button[name="dir"][value="next"]').click();

async function irParaEspecificacoes(page: Page, tipo: string, marca = 'Ping') {
  await avancar(page);
  await page.locator('select[name="brand"]').selectOption(marca);
  await page.locator('input[name="model"]').fill('Modelo Teste');
  await page.locator('label.radio-card', { hasText: tipo }).first().click();
  await avancar(page);
}

test('putter não pede flex nem categoria da cabeça; kit pede a composição', async ({ app, page }) => {
  await app.loginDemo('joao', '/vendedor/cadastrar/taco');
  await irParaEspecificacoes(page, 'Putter');
  await expect(page.locator('select[name="shaftMaterial"]')).toBeVisible();
  await expect(page.locator('select[name="flex"]')).toHaveCount(0);
  await expect(page.locator('select[name="headCategory"]')).toHaveCount(0);
  await expect(page.locator('input[name="setInfo"]')).toHaveCount(0);

  await page.locator('button[name="dir"][value="back"]').click();
  await page.locator('label.radio-card', { hasText: 'Conjunto/Kit' }).click();
  await avancar(page);
  await expect(page.locator('select[name="flex"]')).toBeVisible();
  await expect(page.locator('input[name="setInfo"]')).toBeVisible();
});

test('lista de marcas de taco não tem FootJoy nem Nike e aceita outra marca', async ({ app, page }) => {
  await app.loginDemo('joao', '/vendedor/cadastrar/taco');
  await avancar(page);
  const marcas = await page.locator('select[name="brand"] option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  expect(marcas).not.toContain('FootJoy');
  expect(marcas).not.toContain('Nike');
  expect(marcas).toContain('Outra');

  await page.locator('select[name="brand"]').selectOption('Outra');
  await page.locator('input[name="brandOther"]').fill('Honma');
  await page.locator('input[name="model"]').fill('TW757');
  await page.locator('label.radio-card', { hasText: 'Driver' }).click();
  for (let i = 0; i < 4; i++) await avancar(page);
  await page.locator('input[name="price"]').fill('1500');
  await expect(page.locator('[data-fee-note]')).toContainText('10%');
  await avancar(page);
  await page.locator('button[name="dir"][value="publish"]').click();
  await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/produto\/t\d+$/);
  const novo = await app.store<any>(`STORE.products[STORE.products.length-1]`);
  expect(novo.brand).toBe('Honma');
  expect(novo).not.toHaveProperty('brandOther');
});

test('passo de preço mostra quanto o vendedor recebe', async ({ app, page }) => {
  await app.loginDemo('joao', '/vendedor/cadastrar/taco');
  await page.evaluate('WIZARD_DATA.price = 1000');
  await page.evaluate(() => { location.hash = '#/vendedor/cadastrar/taco?step=6'; });
  await expect(page.locator('[data-fee-note]')).toContainText(/você recebe R\$\s?900,00/);
});

test('painel de filtros continua aberto depois de escolher um filtro @celular', async ({ app, page }) => {
  test.skip(test.info().project.name !== 'celular');
  await app.open('#/busca?cat=taco');
  await page.locator('.mobile-filter-bar [data-action="toggle-filters"]').click();
  await expect(page.locator('#filters-panel')).toHaveClass(/open/);
  await page.locator('#filters-panel .filter-opt').first().click();
  await expect.poll(() => page.evaluate(() => location.hash)).not.toBe('#/busca?cat=taco');
  await expect(page.locator('#filters-panel')).toHaveClass(/open/);
});

test('filtro de vendedor lista também quem tem anúncio real', async ({ app, page, sb }) => {
  const vendedor = { id: '9b2d4c1e-7a6f-4e3d-8c2b-1a0f9e8d7c6b', name: 'Matheus Vendedor', city: 'Porto Alegre', state: 'RS', bio: '', rating: 0, rating_count: 0, avg_rating: 0, sales_count: 0, purchases_count: 0, initials: 'MV', color: '#8A611A', verified: false, joined: '2026-12-16', created_at: '2026-12-16T00:00:00Z', role: 'user', status: 'ativo' };
  sb.on((c) => {
    if (c.path === '/rest/v1/products' && c.method === 'GET') return { status: 200, json: [{ id: 't-real-1', seller_id: vendedor.id, status: 'ativo', price: 900, data: { category: 'taco', type: 'Putter', brand: 'Ping', model: 'Anser', hand: 'Destro', condition: 'Bom', headCondition: 'Bom', photos: [] } }] };
    if (c.path === '/rest/v1/profiles' && c.method === 'GET') return { status: 200, json: [vendedor] };
    return undefined;
  });
  await app.open('#/');
  await expect.poll(() => app.store<boolean>(`!!sellerById('${vendedor.id}')`)).toBe(true);
  await app.go('#/busca?cat=taco');
  const nomes = await page.locator('select[data-onchange] option, #filters-panel select option').evaluateAll((os) => os.map((o) => o.textContent || ''));
  expect(nomes.join('|')).toContain('Matheus Vendedor');
});

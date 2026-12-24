// Fluxos do vendedor em modo demonstração (dados locais, sem Supabase).
import { test, expect, type Page } from '../support/fixtures';

/** Gera uma foto JPEG pequena no próprio navegador (sem arquivo no repositório). */
async function fotoDeTeste(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 320; c.height = 240;
    const g = c.getContext('2d')!;
    g.fillStyle = '#2F6B4F'; g.fillRect(0, 0, 320, 240);
    g.fillStyle = '#fff'; g.fillRect(140, 40, 40, 160);
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  });
  return { name: 'taco.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') };
}

const avancar = (page: Page) => page.locator('button[name="dir"][value="next"]').click();
const passo = (page: Page) => page.evaluate(() => Number((document.querySelector('form[data-form="wizard-step"]') as HTMLElement)?.dataset.step));

test.describe('vendedor', () => {
  test('cadastra um taco pelo assistente de 7 passos, com foto, e publica @celular', async ({ app, page, sb }) => {
    await app.loginDemo('joao', '/vendedor/cadastrar/taco');
    const antes = await app.store<number>('STORE.products.length');

    // 1. Fotos: envia uma foto no quadro "Vista geral"
    await page.locator('input[data-action="photo-input"][data-label="Vista geral"]').setInputFiles(await fotoDeTeste(page));
    await expect(page.locator('.photo-slot.filled')).toHaveCount(1);
    await avancar(page);
    await expect.poll(() => passo(page)).toBe(2);

    // 2. Identificação (inclui uma das marcas novas)
    await page.locator('select[name="brand"]').selectOption('Scotty Cameron');
    await page.locator('input[name="model"]').fill('Phantom X 5');
    await page.locator('label.radio-card', { hasText: 'Putter' }).click();
    await page.locator('input[name="year"]').fill('2022');
    await avancar(page);
    await expect.poll(() => passo(page)).toBe(3);

    // 3. Especificações
    await page.locator('input[name="length"]').fill('34"');
    await page.locator('select[name="shaftMaterial"]').selectOption('Aço');
    await avancar(page);

    // 4. Estado
    await page.locator('.condition-scale').nth(0).locator('label', { hasText: 'Excelente' }).click();
    await page.locator('.condition-scale').nth(1).locator('label', { hasText: 'Muito bom' }).click();
    await page.locator('.condition-scale').nth(2).locator('label', { hasText: /^Bom$/ }).click();
    await avancar(page);

    // 5. Complementos
    await page.locator('textarea[name="description"]').fill('Putter guardado com capa, pouco uso.');
    await avancar(page);

    // 6. Preço
    await page.locator('input[name="price"]').fill('2350');
    await avancar(page);
    await expect.poll(() => passo(page)).toBe(7);

    // 7. Revisão e publicação
    await expect(page.locator('#app')).toContainText('Phantom X 5');
    await page.locator('button[name="dir"][value="publish"]').click();
    await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/produto\/t\d+$/);

    const novo = await app.store<any>(`STORE.products[STORE.products.length-1]`);
    expect(await app.store<number>('STORE.products.length')).toBe(antes + 1);
    expect(novo).toMatchObject({
      category: 'taco', status: 'ativo', sellerId: 'joao', brand: 'Scotty Cameron', model: 'Phantom X 5',
      type: 'Putter', price: 2350, headCondition: 'Excelente', condition: 'Excelente', year: 2022,
    });
    // A foto enviada fica como data URL local (modo demonstração) e nada vai para o Storage.
    expect(novo.photos[0]).toContain('data:image/jpeg;base64,');
    expect(sb.calls.filter((c) => c.path.startsWith('/storage/'))).toEqual([]);
    await expect(page.locator('#app')).toContainText('Scotty Cameron');

    // O anúncio novo aparece na busca
    await app.go('#/busca?q=phantom');
    await expect(page.locator('article.pcard', { hasText: 'Phantom X 5' })).toBeVisible();
  });

  test('voltar no assistente mantém o que foi preenchido', async ({ app, page }) => {
    await app.loginDemo('joao', '/vendedor/cadastrar/taco');
    await avancar(page);
    await page.locator('select[name="brand"]').selectOption('Ping');
    await page.locator('input[name="model"]').fill('G430 Max');
    await avancar(page);
    await page.locator('button[name="dir"][value="back"]').click();
    await expect.poll(() => passo(page)).toBe(2);
    await expect(page.locator('select[name="brand"]')).toHaveValue('Ping');
    await expect(page.locator('input[name="model"]')).toHaveValue('G430 Max');
  });

  test('salva rascunho de bolas e depois exclui o rascunho', async ({ app, page }) => {
    await app.loginDemo('joao', '/vendedor/cadastrar/bola');
    await page.locator('select[name="brand"]').selectOption('Titleist');
    await page.locator('input[name="model"]').fill('Pro V1 teste');
    await page.locator('input[name="color"]').fill('Branca');
    await page.locator('input[name="price"]').fill('150');
    await page.locator('button[name="dir"][value="draft"]').click();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/vendedor/anuncios?status=rascunho');
    const rascunho = await app.store<any>(`STORE.products.find(p => p.model === 'Pro V1 teste')`);
    expect(rascunho).toMatchObject({ status: 'rascunho', category: 'bola', offersAccepted: false, quantity: 12 });

    page.once('dialog', (d) => d.accept());
    await page.locator(`[data-action="delete-listing"][data-id="${rascunho.id}"]`).click();
    await expect.poll(() => app.store<any>(`STORE.products.find(p => p.model === 'Pro V1 teste') || null`)).toBeNull();
  });

  test('publica sapato e o anúncio fica fora da busca enquanto pausado', async ({ app, page }) => {
    await app.loginDemo('joao', '/vendedor/cadastrar/sapato');
    await page.locator('select[name="brand"]').selectOption('FootJoy');
    await page.locator('input[name="model"]').fill('Premiere Teste');
    await page.locator('select[name="size"]').selectOption('42');
    await page.locator('input[name="color"]').fill('Branco');
    await page.locator('.condition-scale label', { hasText: 'Muito bom' }).click();
    await page.locator('input[name="price"]').fill('480');
    await page.locator('button[name="dir"][value="publish"]').click();
    await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/produto\/s\d+$/);
    const id = await page.evaluate(() => location.hash.split('/').pop()!);
    expect(await app.store<any>(`productById('${id}')`)).toMatchObject({ size: 42, status: 'ativo', condition: 'Muito bom' });

    await app.go('#/vendedor/anuncios');
    await page.locator(`[data-action="set-status"][data-id="${id}"][data-status="pausado"]`).click();
    await expect.poll(() => app.store<string>(`productById('${id}').status`)).toBe('pausado');
    const naBusca = await page.evaluate((pid) => (window as any).filterAndSort(new URLSearchParams('')).some((p: any) => p.id === pid), id);
    expect(naBusca).toBe(false);

    await page.locator(`[data-action="set-status"][data-id="${id}"][data-status="ativo"]`).click();
    await expect.poll(() => app.store<string>(`productById('${id}').status`)).toBe('ativo');
  });

  test('edita o preço de um anúncio existente', async ({ app, page }) => {
    await app.loginDemo('joao', '/vendedor/cadastrar/taco/t001');
    for (let i = 1; i < 6; i++) await avancar(page);
    await expect.poll(() => passo(page)).toBe(6);
    await page.locator('input[name="price"]').fill('1700');
    await avancar(page);
    await page.locator('button[name="dir"][value="publish"]').click();
    await expect.poll(() => app.store<number>(`productById('t001').price`)).toBe(1700);
    expect(await app.store<number>(`STORE.products.filter(p => p.id === 't001').length`)).toBe(1);
  });

  test('não edita anúncio de outro vendedor', async ({ app, page }) => {
    await app.loginDemo('joao', '/vendedor/cadastrar/taco/t002');
    await expect(page.locator('#app')).toContainText('Página não encontrada');
  });

  test('responde pergunta e aceita oferta', async ({ app, page }) => {
    // Comprador pergunta e oferta no anúncio da Carla
    await app.loginDemo('joao', '/produto/t002');
    await page.locator('form[data-form="ask-question"] textarea, form[data-form="ask-question"] input[name="question"]').first().fill('Aceita troca?');
    await page.locator('form[data-form="ask-question"] button[type="submit"]').click();
    await page.locator('[data-action="make-offer"]').click();
    await page.locator('#modal-root input[name="amount"]').fill('1950');
    await page.locator('#modal-root button[type="submit"]').click();
    const oferta = await app.store<any>(`STORE.offers.find(o => o.productId === 't002' && o.buyerId === 'joao')`);

    // Vendedora responde e aceita
    await app.loginDemo('carla', '/vendedor/perguntas');
    const q = await app.store<any>(`STORE.questions['t002'].find(q => q.text === 'Aceita troca?')`);
    const form = page.locator(`form[data-form="answer-question"][data-question-id="${q.id}"]`);
    await form.locator('textarea, input').first().fill('Não, só venda.');
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => app.store<string>(`STORE.questions['t002'].find(q => q.text === 'Aceita troca?').answer`)).toBe('Não, só venda.');

    await app.go('#/vendedor/ofertas');
    await page.locator(`[data-action="offer-accept"][data-id="${oferta.id}"]`).click();
    await expect.poll(() => app.store<string>(`STORE.offers.find(o => o.id === '${oferta.id}').status`)).toBe('aceita');
  });

  test('painel do vendedor mostra os próprios anúncios', async ({ app, page }) => {
    await app.loginDemo('joao', '/vendedor/anuncios');
    await expect(page.locator('#app')).toContainText('Stealth 2');
    await expect(page.locator('#app')).not.toContainText('Paradym'); // anúncio da Carla
  });
});

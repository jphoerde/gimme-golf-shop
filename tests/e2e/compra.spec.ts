// Fluxos do comprador em modo demonstração (dados locais, sem Supabase).
import { test, expect } from '../support/fixtures';

test.describe('comprador', () => {
  test('busca pelo topo encontra o produto e abre a página dele @celular', async ({ app, page }) => {
    await app.open('#/busca?q=stealth');
    const card = page.locator('article.pcard', { hasText: 'Stealth 2' }).first();
    await expect(card).toBeVisible();
    await card.click();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/produto/t001');
    await expect(page.locator('#app')).toContainText('TaylorMade');
    await expect(page.locator('#app')).toContainText(/1\.850,00/);
  });

  test('busca sem resultado mostra estado vazio', async ({ app, page }) => {
    await app.open('#/busca?q=produto-que-nao-existe-xyz');
    await expect(page.locator('article.pcard')).toHaveCount(0);
  });

  test('visitante que tenta comprar vai para o login e volta ao checkout', async ({ app, page }) => {
    await app.open('#/produto/t002');
    await page.locator('[data-action="buy-now"]').click();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/login?next=%2Fcheckout%2Ft002');
    await page.locator('[data-action="quick-login"][data-id="joao"]').click();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/checkout/t002');
    await expect(page.locator('#app')).toContainText('Finalizar compra');
  });

  test('favoritar e desfavoritar', async ({ app, page }) => {
    await app.loginDemo('joao', '/produto/t002');
    await page.locator('.btn[data-action="toggle-fav"][data-id="t002"]').click();
    await expect.poll(() => app.store<string[]>('STORE.favorites')).toContain('t002');
    await app.go('#/favoritos');
    await expect(page.locator('#app')).toContainText('Paradym');
    await page.locator('[data-action="toggle-fav"][data-id="t002"]').first().click();
    await expect.poll(() => app.store<string[]>('STORE.favorites')).not.toContain('t002');
  });

  test('visitante que favorita é mandado para o login', async ({ app, page }) => {
    await app.open('#/');
    await page.locator('article.pcard [data-action="toggle-fav"]').first().click();
    await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/login\?next=/);
  });

  test('fazer uma pergunta ao vendedor', async ({ app, page }) => {
    await app.loginDemo('joao', '/produto/t002');
    const form = page.locator('form[data-form="ask-question"]');
    await form.locator('textarea, input[name="question"]').first().fill('O grip é original?');
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('#app')).toContainText('O grip é original?');
    expect(await app.toastText()).toContain('Pergunta enviada');
  });

  test('fazer uma oferta', async ({ app, page }) => {
    await app.loginDemo('joao', '/produto/t002');
    await page.locator('[data-action="make-offer"]').click();
    const modal = page.locator('#modal-root form[data-form="offer-amount"]');
    await modal.locator('input[name="amount"]').fill('1900');
    await modal.locator('textarea[name="message"]').fill('Fecho hoje');
    await modal.locator('button[type="submit"]').click();
    await expect(page.locator('#modal-root')).toBeEmpty();
    const oferta = await app.store<any>(`STORE.offers.find(o => o.productId === 't002' && o.buyerId === 'joao')`);
    expect(oferta).toMatchObject({ amount: 1900, status: 'pendente', message: 'Fecho hoje' });
  });

  test('vendedor não vê botão de compra no próprio anúncio nem acessa o checkout dele', async ({ app, page }) => {
    await app.loginDemo('carla', '/produto/t002');
    await expect(page.locator('[data-action="buy-now"]')).toHaveCount(0);
    await app.go('#/checkout/t002');
    await expect(page.locator('#app')).toContainText('Página não encontrada');
  });

  test('compra completa com PIX até a entrega e liberação do pagamento @celular', async ({ app, page }) => {
    await app.loginDemo('joao', '/checkout/t002');
    const precoAntes = await app.store<number>(`productById('t002').price`);

    // 1. Resumo
    await expect(page.locator('#app')).toContainText('Resumo da compra');
    await page.locator('button[name="dir"][value="next"]').click();

    // 2. Endereço
    await page.locator('input[name="street"]').fill('Rua dos Andradas, 1000');
    await page.locator('input[name="city"]').fill('Porto Alegre');
    await page.locator('select[name="state"]').selectOption('RS');
    await page.locator('input[name="zip"]').fill('90020-000');
    await page.locator('button[name="dir"][value="next"]').click();

    // 3. Frete: expresso
    await page.locator('label.pay-option', { hasText: 'Expresso' }).click();
    await expect(page.locator('input[name="freight"][value="expresso"]')).toBeChecked();
    await page.locator('button[name="dir"][value="next"]').click();
    await expect(page.locator('.summary-line.total')).toContainText(/2\.158,00/); // 2100 + 58

    // 4. Pagamento: PIX
    await page.locator('label.pay-option', { hasText: 'PIX' }).click();
    await expect(page.locator('input[name="payment"][value="pix"]')).toBeChecked();
    await page.locator('button[name="dir"][value="next"]').click();

    await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/compras\/PED-\d{5}\?success=1$/);
    const pedido = await app.store<any>(`STORE.orders.find(o => o.productId === 't002' && o.buyerId === 'joao')`);
    expect(pedido).toMatchObject({
      price: precoAntes, freight: 58, payment: 'PIX', orderStatus: 'aguardando_envio',
      addressCity: 'Porto Alegre', addressState: 'RS', deliveryMethod: 'correios',
    });
    // Dados de cartão nunca são guardados quando o pagamento é PIX.
    expect(JSON.stringify(pedido)).not.toMatch(/cardNumber|cvv/i);
    expect(await app.store<string>(`productById('t002').status`)).toBe('vendido');

    // Vendedora informa o código de rastreio
    await app.loginDemo('carla', `/vendedor/vendas/${pedido.id}`);
    const rastreio = page.locator('form[data-form="add-tracking"]');
    await rastreio.locator('input[name="trackingCode"]').fill('aa123456789br');
    await rastreio.locator('button[type="submit"]').click();
    await expect.poll(() => app.store<string>(`STORE.orders.find(o => o.id === '${pedido.id}').orderStatus`)).toBe('enviado');
    expect(await app.store<string>(`STORE.orders.find(o => o.id === '${pedido.id}').trackingCode`)).toBe('AA123456789BR');

    // Simula a entrega pelos Correios (mock, sem rede) e o comprador confirma
    await page.evaluate((id) => {
      const o = STORE.orders.find((x: any) => x.id === id);
      (window as any).markOrderDelivered(o);
      (window as any).saveState();
    }, pedido.id);
    await app.loginDemo('joao', `/compras/${pedido.id}`);
    await page.locator(`[data-action="confirm-received"][data-id="${pedido.id}"]`).click();
    await expect.poll(() => app.store<string>(`STORE.orders.find(o => o.id === '${pedido.id}').orderStatus`)).toBe('concluido');
    expect(await app.store<string>(`STORE.orders.find(o => o.id === '${pedido.id}').paymentReleaseReason`)).toBe('confirmado_comprador');
  });

  test('produto vendido não abre checkout', async ({ app, page }) => {
    await app.loginDemo('joao');
    await page.evaluate(() => { productById('t002').status = 'vendido'; });
    await app.go('#/checkout/t002');
    await expect(page.locator('#app')).toContainText('Página não encontrada');
  });

  test('comprador abre disputa durante o período de proteção', async ({ app, page }) => {
    await app.loginDemo('joao');
    const id = await page.evaluate(() => {
      const o = STORE.orders.find((x: any) => x.buyerId === 'joao' && x.orderStatus === 'protecao')
        || (() => {
          const any = STORE.orders.find((x: any) => x.buyerId === 'joao');
          (window as any).markOrderDelivered(any); return any;
        })();
      (window as any).saveState();
      return o.id;
    });
    await app.go(`#/compras/${id}`);
    await page.locator(`[data-action="report-delivery-problem"][data-id="${id}"]`).click();
    await expect.poll(() => app.store<string>(`STORE.orders.find(o => o.id === '${id}').orderStatus`)).toBe('em_disputa');
  });
});

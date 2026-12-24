// Fitting online e painel de administração (modo demonstração).
import { test, expect } from '../support/fixtures';

test.describe('fitting online', () => {
  test('responde o quiz de driver e recebe perfil e tacos ranqueados @celular', async ({ app, page }) => {
    await app.open('#/fitting');
    const continuar = page.locator('button[name="dir"][value="next"]');
    await expect(continuar).toBeDisabled(); // nada escolhido ainda
    await page.locator('label.radio-card', { has: page.locator('input[value="driver"]') }).click();
    await expect(continuar).toBeEnabled();

    const passos: string[] = [];
    for (let i = 0; i < 6; i++) {
      const passo = await page.locator('form[data-form="fitting-step"]').getAttribute('data-step');
      passos.push(passo!);
      await continuar.click();
      if (passo === 'prioridade') break;
      await expect(page.locator('form[data-form="fitting-step"]')).not.toHaveAttribute('data-step', passo!);
    }
    expect(passos).toEqual(['tipos', 'sobre', 'handicap', 'distancia', 'altura-bola', 'prioridade']);

    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/fitting?step=resultado');
    await expect(page.locator('#app')).toContainText('Seu perfil de taco');
    const perfil = await app.store<any>('STORE.fittingProfile');
    expect(perfil).toMatchObject({ tipos: ['driver'], hand: 'Destro', flex: 'Stiff' }); // 140 m no ferro 7 = Stiff
    await expect(page.locator('article.pcard').first()).toBeVisible();
  });

  test('putter pula as perguntas de distância e altura da bola', async ({ app, page }) => {
    await app.open('#/fitting');
    await page.locator('label.radio-card', { has: page.locator('input[value="putter"]') }).click();
    const passos: string[] = [];
    for (let i = 0; i < 6; i++) {
      const passo = await page.locator('form[data-form="fitting-step"]').getAttribute('data-step');
      passos.push(passo!);
      await page.locator('button[name="dir"][value="next"]').click();
      if (passo === 'prioridade') break;
      await expect(page.locator('form[data-form="fitting-step"]')).not.toHaveAttribute('data-step', passo!);
    }
    expect(passos).toEqual(['tipos', 'sobre', 'handicap', 'prioridade']);
  });

  test('resultado sem perfil volta para o início do quiz', async ({ app, page }) => {
    await app.open('#/fitting?step=resultado');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/fitting');
  });
});

test.describe('administração', () => {
  test('usuário comum não entra no painel', async ({ app, page }) => {
    await app.loginDemo('joao');
    await app.go('#/admin');
    await expect(page.locator('#app')).toContainText('Área restrita');
    // Ações de admin chamadas direto também são recusadas.
    const antes = await app.store<number>('STORE.settings.feeRate');
    await page.evaluate(`(() => { const f = document.createElement('form'); f.innerHTML = '<input name="fee" value="25">'; FORM_HANDLERS['admin-fee'](f); })()`);
    expect(await app.store<number>('STORE.settings.feeRate')).toBe(antes);
  });

  test('admin muda a comissão e pedidos antigos mantêm a taxa da compra', async ({ app, page }) => {
    await app.loginDemo('admin');
    await app.go('#/admin/financeiro');
    const pedido = await app.store<any>('STORE.orders[0]');
    await page.locator('form[data-form="admin-fee"] input[name="fee"]').fill('12');
    await page.locator('form[data-form="admin-fee"] button[type="submit"]').click();
    await expect.poll(() => app.store<number>('STORE.settings.feeRate')).toBe(0.12);
    expect(await app.store<number>(`STORE.orders.find(o => o.id === '${pedido.id}').feeRate`)).toBe(pedido.feeRate ?? 0.1);
    expect(await app.store<string>('STORE.adminLog[0].action')).toBe('config.comissao');
  });

  test('comissão fora de 0 a 30% é recusada', async ({ app, page }) => {
    await app.loginDemo('admin');
    await app.go('#/admin/financeiro');
    await page.evaluate(`(() => { const f = document.createElement('form'); f.innerHTML = '<input name="fee" value="45">'; FORM_HANDLERS['admin-fee'](f); })()`);
    expect(await app.store<number>('STORE.settings.feeRate')).toBe(0.1);
  });

  test('admin suspende um vendedor e os anúncios ativos dele são pausados', async ({ app, page }) => {
    await app.loginDemo('admin');
    await app.go('#/admin/usuarios/bruno');
    await page.locator('[data-action="admin-user-suspend"][data-id="bruno"]').click();
    await page.locator('#modal-root input[name="reason"]').fill('Teste automatizado');
    await page.locator('#modal-root form[data-form="admin-suspend-user"] button[type="submit"]').click();
    await expect.poll(() => app.store<string>(`STORE.users.find(u => u.id === 'bruno').status`)).toBe('suspenso');
    expect(await app.store<number>(`STORE.products.filter(p => p.sellerId === 'bruno' && p.status === 'ativo').length`)).toBe(0);
    expect(await app.store<string>('STORE.adminLog[0].action')).toBe('usuario.suspender');
  });

  test('admin remove um anúncio com motivo', async ({ app, page }) => {
    await app.loginDemo('admin');
    await app.go('#/admin/anuncios');
    await page.locator('[data-action="admin-listing-remove"][data-id="t003"]').click();
    await page.locator('#modal-root form[data-form="admin-remove-listing"] button[type="submit"]').click();
    await expect.poll(() => app.store<string>(`productById('t003').status`)).not.toBe('ativo');
    expect(await app.store<string>('STORE.adminLog[0].action')).toBe('anuncio.remover');
  });
});

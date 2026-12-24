// Página do produto e ofertas (modo demonstração, sem Supabase).
// Do teste de usabilidade de 24/12/2026: no celular o preço e o botão Comprar
// ficavam no fim da página; a oferta aceitava qualquer valor e sumia da tela.
import { test, expect } from '../support/fixtures';

test.describe('página do produto', () => {
  test('no celular, preço e Comprar vêm logo depois das fotos @celular', async ({ app, page }) => {
    await app.open('#/produto/t002');
    const topo = async (sel: string) => (await page.locator(sel).first().boundingBox())!.y;
    const galeria = await topo('.pdp-gallery');
    const preco = await topo('.pdp-price');
    const comprar = await topo('[data-action="buy-now"]');
    const perguntas = await topo('#qa-section');
    expect(preco).toBeGreaterThan(galeria);
    expect(comprar).toBeLessThan(perguntas);
    expect(preco).toBeLessThan(perguntas);
  });

  test('no computador, preço fica ao lado das fotos', async ({ app, page }) => {
    test.skip(test.info().project.name !== 'desktop');
    await app.open('#/produto/t002');
    const galeria = (await page.locator('.pdp-gallery').boundingBox())!;
    const info = (await page.locator('.pdp-info').boundingBox())!;
    expect(info.x).toBeGreaterThan(galeria.x + galeria.width - 1);
    expect(Math.abs(info.y - galeria.y)).toBeLessThan(80);
  });
});

test.describe('ofertas', () => {
  const abrirOferta = async (page: import('@playwright/test').Page) => {
    await page.locator('[data-action="make-offer"]').click();
    return page.locator('#modal-root form[data-form="offer-amount"]');
  };

  test('oferta igual ou acima do preço é recusada com explicação', async ({ app, page }) => {
    await app.loginDemo('joao', '/produto/t002'); // Paradym, R$ 2.100
    const form = await abrirOferta(page);
    await form.locator('input[name="amount"]').evaluate((el: HTMLInputElement) => { el.removeAttribute('max'); el.value = '5000'; });
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('#toast-root')).toContainText('A oferta precisa ser menor');
    expect(await app.store<number>(`STORE.offers.filter(o => o.productId === 't002' && o.buyerId === 'joao').length`)).toBe(0);
  });

  test('depois de ofertar, a página mostra o valor e não deixa ofertar de novo', async ({ app, page }) => {
    await app.loginDemo('joao', '/produto/t002');
    const form = await abrirOferta(page);
    await form.locator('input[name="amount"]').fill('1800');
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('[data-my-offer]')).toContainText('1.800');
    await expect(page.locator('[data-action="make-offer"]')).toHaveCount(0);
    // Mesmo chamando direto, não cria segunda oferta pendente
    await page.evaluate(() => (window as any).openOfferModal('t002'));
    await expect(page.locator('#toast-root')).toContainText('já tem uma oferta');
    expect(await app.store<number>(`STORE.offers.filter(o => o.productId === 't002' && o.buyerId === 'joao').length`)).toBe(1);
  });
});

test('nome do taco não repete o tipo quando o modelo já tem', async ({ app }) => {
  await app.open('#/');
  const nomes = await app.store<string[]>(`[
    productName({category:'taco', model:'Putter teste', type:'Putter'}),
    productName({category:'taco', model:'Stealth 2', type:'Driver'}),
    productName({category:'bola', model:'Pro V1', type:'Driver'}),
  ]`);
  expect(nomes).toEqual(['Putter teste', 'Stealth 2 Driver', 'Pro V1']);
});

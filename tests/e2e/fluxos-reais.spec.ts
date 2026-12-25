// Fluxos com anúncios e contas reais (Supabase simulado, nada sai da máquina).
// Cobrem as travas do teste de usabilidade de 24/12/2026: anúncio de outro
// vendedor quebrava a tela, anúncio novo reaproveitava o código t018, perguntas
// e pausas ficavam só no navegador de quem fez.
import { test, expect, simularUsuarioReal, USUARIO_REAL, type SupabaseMock, type Page } from '../support/fixtures';

async function enviarFoto(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 200; c.height = 150;
    const g = c.getContext('2d')!; g.fillStyle = '#2F6B4F'; g.fillRect(0, 0, 200, 150);
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  });
  await page.locator('input[data-action="photo-input"][data-label="Vista geral"]').setInputFiles({ name: 'taco.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(page.locator('.photo-slot.filled')).toHaveCount(1);
}

const OUTRO_VENDEDOR = {
  id: '9b2d4c1e-7a6f-4e3d-8c2b-1a0f9e8d7c6b', name: 'Matheus Vendedor', city: '', state: '',
  bio: '', rating: 0, rating_count: 0, avg_rating: 0, sales_count: 0, purchases_count: 0,
  initials: 'MV', color: '#8A611A', verified: false, joined: '2026-12-16', created_at: '2026-12-16T00:00:00Z',
  role: 'user', status: 'ativo',
};

function anuncioReal(id: string, sellerId: string, extra: Record<string, unknown> = {}) {
  return {
    id, seller_id: sellerId, status: 'ativo', price: 850,
    data: {
      category: 'taco', type: 'Putter', brand: 'Ping', model: 'Closer Real', description: 'Putter de verdade.',
      location: ', ', condition: 'Muito bom', headCondition: 'Muito bom', hand: 'Destro', offersAccepted: true,
      createdAt: '2026-12-16T00:00:00Z', photos: [], ...extra,
    },
  };
}

/** Banco com um anúncio real de outro vendedor e o perfil público dele. */
function bancoComAnuncioDeOutro(sb: SupabaseMock, perguntas: unknown[] = []) {
  sb.on((c) => {
    if (c.path === '/rest/v1/products' && c.method === 'GET') return { status: 200, json: [anuncioReal('t018', OUTRO_VENDEDOR.id)] };
    if (c.path === '/rest/v1/profiles' && c.method === 'GET' && c.search.includes(OUTRO_VENDEDOR.id)) return { status: 200, json: [OUTRO_VENDEDOR] };
    if (c.path === '/rest/v1/questions' && c.method === 'GET') return { status: 200, json: perguntas };
    return undefined;
  });
}

test.describe('anúncio real de outro vendedor', () => {
  test('visitante abre o anúncio e vê o vendedor, sem tela de erro @celular', async ({ app, page, sb }) => {
    bancoComAnuncioDeOutro(sb, [
      { id: '1f0e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b', product_id: 't018', buyer_id: null, buyer_name: 'Ana', text: 'Tem capa?', answer: 'Tem sim.', created_at: '2026-12-20T10:00:00Z' },
    ]);
    await app.open('#/');
    await expect.poll(() => app.store<boolean>(`!!productById('t018') && !!sellerById('${OUTRO_VENDEDOR.id}')`)).toBe(true);
    await app.go('#/produto/t018');
    await expect(page.locator('#app')).not.toContainText('Algo deu errado');
    await expect(page.locator('#app')).toContainText('Closer Real');
    await expect(page.locator('#app')).toContainText('Matheus Vendedor');
    // Pergunta respondida vinda do banco aparece para todos
    await expect(page.locator('#qa-section')).toContainText('Tem capa?');
    await expect(page.locator('#qa-section')).toContainText('Tem sim.');
    // Perfil sem cidade não vira "," solto no anúncio
    await expect(page.locator('.pdp-quicktags')).not.toContainText(',');

    // Perfil público lido só com as colunas públicas
    const leitura = sb.calls.find((c) => c.path === '/rest/v1/profiles' && c.search.includes(OUTRO_VENDEDOR.id))!;
    expect(new URLSearchParams(leitura.search).get('select')!.split(',')).not.toContain('email');

    await app.go('#/loja/' + OUTRO_VENDEDOR.id);
    await expect(page.locator('#app')).toContainText('Loja de Matheus');
  });

  test('vendedor cujo perfil não carregou não quebra a página', async ({ app, page, sb }) => {
    sb.on((c) => (c.path === '/rest/v1/products' && c.method === 'GET' ? { status: 200, json: [anuncioReal('t-sem-perfil', OUTRO_VENDEDOR.id)] } : undefined));
    await app.open('#/');
    await expect.poll(() => app.store<boolean>(`!!productById('t-sem-perfil')`)).toBe(true);
    await app.go('#/produto/t-sem-perfil');
    await expect(page.locator('#app')).not.toContainText('Algo deu errado');
    await expect(page.locator('#app')).toContainText('Closer Real');
  });
});

test.describe('perguntas em anúncio real', () => {
  test('pergunta de usuário real é gravada no banco para o vendedor', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    bancoComAnuncioDeOutro(sb);
    sb.on((c) => {
      if (c.path === '/rest/v1/questions' && c.method === 'POST') {
        const body = JSON.parse(c.body || '{}');
        return { status: 201, json: { id: '2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d', ...body, answer: null, created_at: '2026-12-24T12:00:00Z' } };
      }
      return undefined;
    });
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/produto/t018');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/produto/t018');
    const form = page.locator('form[data-form="ask-question"]');
    await form.locator('textarea[name="question"]').fill('Aceita retirada em mãos?');
    await form.locator('button[type="submit"]').click();
    expect(await app.toastText()).toContain('Pergunta enviada');

    const envio = sb.calls.find((c) => c.path === '/rest/v1/questions' && c.method === 'POST')!;
    expect(JSON.parse(envio.body!)).toMatchObject({ product_id: 't018', buyer_id: USUARIO_REAL.id, text: 'Aceita retirada em mãos?' });
    await expect(page.locator('#qa-section')).toContainText('Aceita retirada em mãos?');
  });

  test('se o banco recusar, avisa e não finge que enviou', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    bancoComAnuncioDeOutro(sb);
    sb.on((c) => (c.path === '/rest/v1/questions' && c.method === 'POST' ? { status: 403, json: { message: 'negado' } } : undefined));
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/produto/t018');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/produto/t018');
    const form = page.locator('form[data-form="ask-question"]');
    await form.locator('textarea[name="question"]').fill('Ainda disponível?');
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('#toast-root')).toContainText('Não conseguimos enviar a pergunta');
    expect(await app.store<number>(`(STORE.questions['t018']||[]).length`)).toBe(0);
  });
});

test.describe('anúncios do próprio usuário real', () => {
  function bancoComAnuncioProprio(sb: SupabaseMock) {
    sb.on((c) => (c.path === '/rest/v1/products' && c.method === 'GET' ? { status: 200, json: [anuncioReal('t-meu-1', USUARIO_REAL.id)] } : undefined));
  }

  test('pausar, reativar e excluir valem no banco', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    bancoComAnuncioProprio(sb);
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/vendedor/anuncios');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/vendedor/anuncios');

    await page.locator('[data-action="set-status"][data-id="t-meu-1"][data-status="pausado"]').click();
    await expect.poll(() => app.store<string>(`productById('t-meu-1').status`)).toBe('pausado');
    const pausa = sb.calls.find((c) => c.path === '/rest/v1/products' && c.method === 'PATCH')!;
    expect(JSON.parse(pausa.body!).status).toBe('pausado');
    expect(pausa.search).toContain('id=eq.t-meu-1');
    expect(pausa.search).toContain(`seller_id=eq.${USUARIO_REAL.id}`);

    await page.locator('[data-action="set-status"][data-id="t-meu-1"][data-status="ativo"]').click();
    await expect.poll(() => app.store<string>(`productById('t-meu-1').status`)).toBe('ativo');

    page.once('dialog', (d) => d.accept());
    await page.locator('[data-action="delete-listing"][data-id="t-meu-1"]').click();
    await expect.poll(() => app.store<boolean>(`!productById('t-meu-1')`)).toBe(true);
    const exclusao = sb.calls.find((c) => c.path === '/rest/v1/products' && c.method === 'DELETE')!;
    expect(exclusao.search).toContain('id=eq.t-meu-1');
  });

  test('se o banco recusar a pausa, o anúncio continua ativo e o vendedor é avisado', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    bancoComAnuncioProprio(sb);
    sb.on((c) => (c.path === '/rest/v1/products' && c.method === 'PATCH' ? { status: 403, json: { message: 'negado' } } : undefined));
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/vendedor/anuncios');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/vendedor/anuncios');
    await page.locator('[data-action="set-status"][data-id="t-meu-1"][data-status="pausado"]').click();
    await expect(page.locator('#toast-root')).toContainText('Não conseguimos mudar o anúncio');
    expect(await app.store<string>(`productById('t-meu-1').status`)).toBe('ativo');
  });

  test('anúncio novo ganha código único e é criado, nunca sobrescrito', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    bancoComAnuncioDeOutro(sb);
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/vendedor/cadastrar/taco');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/vendedor/cadastrar/taco');
    const avancar = () => page.locator('button[name="dir"][value="next"]').click();
    await enviarFoto(page);
    await avancar();
    await page.locator('select[name="brand"]').selectOption('Ping');
    await page.locator('input[name="model"]').fill('Anser Novo');
    await page.locator('label.radio-card', { hasText: 'Putter' }).click();
    for (let i = 0; i < 4; i++) await avancar();
    await page.locator('input[name="price"]').fill('700');
    await avancar();
    await page.locator('button[name="dir"][value="publish"]').click();

    await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/produto\/t-[0-9a-f-]{36}$/);
    const criacao = sb.calls.find((c) => c.path === '/rest/v1/products' && c.method === 'POST')!;
    const row = JSON.parse(criacao.body!);
    expect(row.id).toMatch(/^t-[0-9a-f-]{36}$/);
    expect(row.id).not.toBe('t018');
    // INSERT puro: sem "merge-duplicates", então nunca sobrescreve o anúncio de outra pessoa.
    expect(criacao.headers['prefer'] || '').not.toContain('merge-duplicates');
    expect(criacao.search).not.toContain('on_conflict');
    expect(await app.store<string>(`productById('t018').model`)).toBe('Closer Real');
  });

  test('se o banco recusar o anúncio, não diz que publicou', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    sb.on((c) => (c.path === '/rest/v1/products' && c.method === 'POST' ? { status: 403, json: { message: 'negado' } } : undefined));
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/vendedor/cadastrar/taco');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/vendedor/cadastrar/taco');
    const antes = await app.store<number>('STORE.products.length');
    const avancar = () => page.locator('button[name="dir"][value="next"]').click();
    await enviarFoto(page);
    await avancar();
    await page.locator('select[name="brand"]').selectOption('Ping');
    await page.locator('input[name="model"]').fill('Anser Recusado');
    await page.locator('label.radio-card', { hasText: 'Putter' }).click();
    for (let i = 0; i < 4; i++) await avancar();
    await page.locator('input[name="price"]').fill('700');
    await avancar();
    await page.locator('button[name="dir"][value="publish"]').click();
    await expect(page.locator('#toast-root')).toContainText('Não conseguimos salvar o anúncio');
    expect(await app.store<number>('STORE.products.length')).toBe(antes);
    expect(await page.evaluate(() => location.hash)).toBe('#/vendedor/cadastrar/taco?step=7');
  });
});

test('anúncio real sem foto real não é publicado', async ({ app, page, sb }) => {
  simularUsuarioReal(sb);
  await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/vendedor/cadastrar/taco');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/vendedor/cadastrar/taco');
  await expect(page.locator('#app')).not.toContainText('simular o envio');
  const avancar = () => page.locator('button[name="dir"][value="next"]').click();
  await avancar();
  await page.locator('select[name="brand"]').selectOption('Ping');
  await page.locator('input[name="model"]').fill('Anser Sem Foto');
  await page.locator('label.radio-card', { hasText: 'Putter' }).click();
  for (let i = 0; i < 4; i++) await avancar();
  await page.locator('input[name="price"]').fill('700');
  await avancar();
  await page.locator('button[name="dir"][value="publish"]').click();
  await expect(page.locator('#toast-root')).toContainText('pelo menos uma foto real');
  expect(sb.calls.filter((c) => c.path === '/rest/v1/products' && c.method === 'POST')).toHaveLength(0);
});

test('editar anúncio real sem foto nova mantém as fotos que ele já tinha', async ({ app, page, sb }) => {
  simularUsuarioReal(sb);
  const foto = `https://twgwikobhfzgiavxqxnh.supabase.co/storage/v1/object/public/product-photos/${USUARIO_REAL.id}/1-vista-geral.jpg`;
  sb.on((c) => (c.path === '/rest/v1/products' && c.method === 'GET'
    ? { status: 200, json: [anuncioReal('t-meu-foto', USUARIO_REAL.id, { photos: [`<span class="plate"><img src="${foto}" alt="Vista geral"></span>`], photoLabels: ['Vista geral'], price: 850 })] }
    : undefined));
  await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/vendedor/cadastrar/taco/t-meu-foto');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/vendedor/cadastrar/taco/t-meu-foto');
  for (let i = 0; i < 6; i++) await page.locator('button[name="dir"][value="next"]').click();
  await page.locator('button[name="dir"][value="publish"]').click();
  await expect.poll(() => sb.calls.filter((c) => c.path === '/rest/v1/products' && c.method === 'PATCH').length).toBe(1);
  const edicao = JSON.parse(sb.calls.find((c) => c.path === '/rest/v1/products' && c.method === 'PATCH')!.body!);
  expect(edicao.data.photos[0]).toContain(foto);
});

test('cadastro lista os 27 estados', async ({ app, page }) => {
  await app.open('#/cadastro');
  const ufs = await page.locator('form[data-form="signup"] select[name="state"] option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  expect(ufs).toHaveLength(27);
  for (const uf of ['AC', 'AL', 'AP', 'MA', 'PB', 'PI', 'RN', 'RO', 'RR', 'SE', 'TO', 'RS', 'SP']) expect(ufs).toContain(uf);
});

test('anúncio novo de demonstração não reaproveita código depois de recarregar', async ({ app, page }) => {
  await app.loginDemo('joao', '/vendedor/anuncios');
  // Depois de recarregar a página o contador de códigos recomeça do zero, mas os
  // anúncios salvos continuam no STORE. O código novo não pode repetir nenhum.
  const resultado = await page.evaluate(() => {
    Object.keys(__pidCounters).forEach((k) => { delete __pidCounters[k]; });
    const id = newProductId('t', 'joao');
    return { id, repetido: STORE.products.some((p: any) => p.id === id) };
  });
  expect(resultado.repetido).toBe(false);
  expect(resultado.id).toMatch(/^t\d+$/);
});

test('anúncio real sem data no JSON não quebra a busca', async ({ app, page, sb }) => {
  sb.on((c) => (c.path === '/rest/v1/products' && c.method === 'GET'
    ? { status: 200, json: [{ ...anuncioReal('t-sem-data', OUTRO_VENDEDOR.id, { createdAt: undefined }), created_at: '2026-12-20T00:00:00Z' }] }
    : undefined));
  await app.open('#/');
  await expect.poll(() => app.store<boolean>(`!!productById('t-sem-data')`)).toBe(true);
  for (const rota of ['#/busca?cat=taco', '#/busca?cat=taco&sort=recentes']) {
    await app.go(rota);
    await expect(page.locator('#app')).not.toContainText('Algo deu errado');
  }
  expect(await app.store<string>(`productById('t-sem-data').createdAt`)).toBe('2026-12-20T00:00:00Z');
});

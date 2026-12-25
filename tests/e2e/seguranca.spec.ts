// Testes de segurança e integração com o Supabase (100% simulado).
// Nenhuma chamada sai da máquina: o "usuário real" e o banco são falsos.
import { test, expect, simularUsuarioReal, USUARIO_REAL, type Page } from '../support/fixtures';

async function fotoDeTeste(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 200; c.height = 150;
    const g = c.getContext('2d')!; g.fillStyle = '#8A611A'; g.fillRect(0, 0, 200, 150);
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  });
  return { name: 'IMG_0001.HEIC', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') };
}

test.describe('login e cadastro (Supabase simulado)', () => {
  test('login por e-mail entra e nunca pede colunas privadas do perfil', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/perfil');
    await expect.poll(() => app.store<string>('STORE.currentUserId')).toBe(USUARIO_REAL.id);
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/perfil');
    await expect(page.locator('#app')).toContainText('Teste Automatizado');

    const leiturasPerfil = sb.calls.filter((c) => c.path === '/rest/v1/profiles' && c.method === 'GET');
    expect(leiturasPerfil.length).toBeGreaterThan(0);
    for (const c of leiturasPerfil) {
      const select = new URLSearchParams(c.search).get('select') || '';
      expect(select, 'profiles nunca com select=*').not.toBe('*');
      expect(select.split(','), 'e-mail e telefone não são lidos pela API').not.toContain('email');
      expect(select.split(',')).not.toContain('phone');
    }
  });

  test('senha errada mostra erro e não entra', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    await app.loginReal(USUARIO_REAL.email, 'senha-errada-1');
    expect(await app.toastText()).toContain('E-mail ou senha incorretos');
    expect(await app.store('STORE.currentUserId')).toBeNull();
  });

  test('login não redireciona para fora do site (open redirect)', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '//evil.example/roubo');
    await expect.poll(() => app.store<string>('STORE.currentUserId')).toBe(USUARIO_REAL.id);
    expect(new URL(page.url()).host).toBe(new URL(test.info().project.use.baseURL!).host);
    expect(sb.blocked.filter((b) => b.includes('evil.example'))).toEqual([]);
  });

  test('cadastro com senha fraca é barrado antes de chamar o Supabase', async ({ app, page, sb }) => {
    await app.open('#/cadastro');
    const form = page.locator('form[data-form="signup"]');
    await form.locator('input[name="fullName"]').fill('Fulano Teste');
    await form.locator('input[name="email"]').fill('fulano@exemplo.invalid');
    await form.locator('input[name="password"]').fill('12345678'); // sem letras
    await form.locator('input[name="city"]').fill('Porto Alegre');
    await form.locator('select[name="state"]').selectOption('RS');
    await form.locator('button[type="submit"]').click();
    expect(await form.locator('input[name="password"]').evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
    expect(sb.calls.filter((c) => c.path.startsWith('/auth/v1/signup'))).toEqual([]);
  });

  test('cadastro não tenta se dar papel de admin nem verificado', async ({ app, page, sb }) => {
    sb.allowWrites = true;
    const novoId = '0e9a7c1d-2b3f-4a5e-8c6d-7f8091a2b3c4';
    sb.on((c) => {
      if (c.path === '/auth/v1/signup') {
        return { status: 200, json: { id: novoId, aud: 'authenticated', role: 'authenticated', email: 'fulano@exemplo.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-12-24T00:00:00Z' } };
      }
      return undefined;
    });
    await app.open('#/cadastro');
    const form = page.locator('form[data-form="signup"]');
    await form.locator('input[name="fullName"]').fill('Fulano Teste');
    await form.locator('input[name="email"]').fill('fulano@exemplo.invalid');
    await form.locator('input[name="password"]').fill('SenhaBoa123');
    await form.locator('input[name="city"]').fill('Porto Alegre');
    await form.locator('select[name="state"]').selectOption('RS');
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => sb.calls.filter((c) => c.path === '/rest/v1/profiles' && c.method === 'POST').length).toBe(1);
    const perfil = JSON.parse(sb.calls.find((c) => c.path === '/rest/v1/profiles' && c.method === 'POST')!.body!);
    expect(perfil.id).toBe(novoId);
    expect(perfil).not.toHaveProperty('role');
    expect(perfil.verified).toBe(false);
  });
});

// Bug encontrado por esta bateria (24/12/2026) e corrigido: se a conta existe no
// Auth mas o perfil não existe em profiles, o login quebrava com TypeError.
// Agora o login tenta criar o perfil; se nem isso der, avisa e encerra a sessão.
test('login de conta sem perfil mostra mensagem em vez de quebrar', async ({ app, sb }) => {
  simularUsuarioReal(sb);
  sb.on((c) => (c.path === '/rest/v1/profiles' && c.method === 'GET' ? { status: 406, json: { code: 'PGRST116' } } : undefined));
  sb.on((c) => (c.path === '/rest/v1/profiles' && c.method === 'POST' ? { status: 403, json: { message: 'negado' } } : undefined));
  await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha);
  expect(await app.toastText()).toContain('perfil');
  await expect.poll(() => app.store('STORE.currentUserId')).toBeNull();
});

test('login de conta sem perfil cria o perfil e entra', async ({ app, sb }) => {
  simularUsuarioReal(sb);
  let criado = false;
  sb.on((c) => {
    if (c.path === '/rest/v1/profiles' && c.method === 'POST') { criado = true; return { status: 201, json: [] }; }
    if (c.path === '/rest/v1/profiles' && c.method === 'GET' && !criado) return { status: 406, json: { code: 'PGRST116' } };
    return undefined;
  });
  await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha);
  await expect.poll(() => app.store<string>('STORE.currentUserId')).toBe(USUARIO_REAL.id);
  const perfil = JSON.parse(sb.calls.find((c) => c.path === '/rest/v1/profiles' && c.method === 'POST')!.body!);
  expect(perfil.id).toBe(USUARIO_REAL.id);
  expect(perfil).not.toHaveProperty('role');
});

test.describe('gravações de usuário real vão com o dono certo', () => {
  test('anúncio publicado vai ao Supabase com seller_id do usuário e a foto sobe para o Storage', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/vendedor/cadastrar/taco');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/vendedor/cadastrar/taco');

    await page.locator('input[data-action="photo-input"][data-label="Vista geral"]').setInputFiles(await fotoDeTeste(page));
    await expect(page.locator('.photo-slot.filled')).toHaveCount(1);
    const upload = sb.calls.find((c) => c.path.startsWith('/storage/v1/object/product-photos/'));
    expect(upload, 'foto enviada ao bucket product-photos').toBeTruthy();
    // Caminho dentro da pasta do próprio usuário, sempre .jpg, sem sobrescrever (upsert:false).
    expect(upload!.path).toMatch(new RegExp(`^/storage/v1/object/product-photos/${USUARIO_REAL.id}/\\d+-vista-geral\\.jpg$`));
    expect(upload!.headers['x-upsert']).toBe('false');

    const avancar = () => page.locator('button[name="dir"][value="next"]').click();
    await avancar();
    await page.locator('select[name="brand"]').selectOption('Ping');
    await page.locator('input[name="model"]').fill('Anser Teste');
    await page.locator('label.radio-card', { hasText: 'Putter' }).click();
    for (let i = 0; i < 4; i++) await avancar();
    await page.locator('input[name="price"]').fill('999');
    await avancar();
    await page.locator('button[name="dir"][value="publish"]').click();

    await expect.poll(() => sb.calls.filter((c) => c.path === '/rest/v1/products' && c.method === 'POST').length).toBe(1);
    const row = JSON.parse(sb.calls.find((c) => c.path === '/rest/v1/products' && c.method === 'POST')!.body!);
    expect(row).toMatchObject({ seller_id: USUARIO_REAL.id, status: 'ativo', price: 999 });
    expect(row.data.photos[0]).toContain(`/storage/v1/object/public/product-photos/${USUARIO_REAL.id}/`);
  });

  // Falha ALTA da revisão de segurança (24/12/2026): o navegador criava pedido
  // direto em orders, com o Pix simulado. Agora pedido só nasce no servidor,
  // depois do pagamento confirmado; sem gateway, conta real não conclui compra.
  test('compra de usuário real não cria pedido sem pagamento', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha, '/checkout/t002');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/checkout/t002');
    await expect(page.locator('[data-checkout-blocked]')).toContainText('Pagamento online em breve');
    const pedidosAntes = await app.store<number>('STORE.orders.length');

    await page.locator('button[name="dir"][value="next"]').click();
    await page.locator('input[name="street"]').fill('Rua Teste, 1');
    await page.locator('input[name="zip"]').fill('90000-000');
    await page.locator('button[name="dir"][value="next"]').click();
    await page.locator('button[name="dir"][value="next"]').click();
    const confirmar = page.locator('button[name="dir"][value="next"]');
    await expect(confirmar).toContainText('Pagamento indisponível');
    await confirmar.click();

    await expect(page.locator('#toast-root')).toContainText(/pagamento online ainda não está disponível/i);
    await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/checkout\/t002/);
    expect(await app.store<number>('STORE.orders.length')).toBe(pedidosAntes);
    expect(await app.store<string>(`productById('t002').status`)).toBe('ativo');
    // Nada foi enviado ao banco: nem pedido, nem produto marcado como vendido.
    expect(sb.calls.filter((c) => c.path === '/rest/v1/orders' && c.method !== 'GET')).toHaveLength(0);
    expect(sb.calls.filter((c) => c.path === '/rest/v1/products' && c.method !== 'GET')).toHaveLength(0);
  });

  test('sair encerra a sessão no Supabase', async ({ app, page, sb }) => {
    simularUsuarioReal(sb);
    await app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha);
    expect(await app.toastText()).toContain('Bem-vindo de volta');
    await page.evaluate(`ACTIONS['logout']()`);
    await expect.poll(() => sb.calls.some((c) => c.path === '/auth/v1/logout')).toBe(true);
    await expect.poll(() => app.store('STORE.currentUserId')).toBeNull();
  });
});

test.describe('XSS: dados escritos por outros usuários', () => {
  const XSS = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>';

  test.beforeEach(async ({ sb }) => {
    sb.on((c) => {
      if (c.path === '/rest/v1/products' && c.method === 'GET') {
        return { status: 200, json: [{
          id: 'xss001', seller_id: 'joao', status: 'ativo', price: 100,
          data: {
            category: 'taco', type: 'Driver', brand: 'Ping', model: XSS, description: XSS,
            location: XSS, condition: 'Bom', headCondition: 'Bom', hand: 'Destro', createdAt: '2026-12-24T00:00:00Z',
            photos: ['<img src="x" onerror="window.__xss=3">', '<span class="plate"><img src="img/driver_a.webp" alt="ok"></span>'],
          },
        }] };
      }
      return undefined;
    });
  });

  test('anúncio malicioso vindo do banco não executa script na home, busca e página do produto', async ({ app, page }) => {
    await app.open('#/');
    await expect.poll(() => app.store<boolean>(`!!productById('xss001')`)).toBe(true);
    await page.evaluate(() => render());
    for (const rota of ['#/', '#/busca?q=ping', '#/produto/xss001']) {
      await app.go(rota);
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => (window as any).__xss ?? null), `script executou em ${rota}`).toBeNull();
      const perigosos = await page.locator('#app [onerror], #app script').count();
      expect(perigosos, `elemento perigoso em ${rota}`).toBe(0);
    }
  });
});

test.describe('modo demonstração não fala com a produção', () => {
  test('visitante só faz leituras no Supabase', async ({ app, sb }) => {
    await app.open('#/');
    await app.go('#/busca?cat=taco');
    await app.go('#/produto/t001');
    // A fixture já falha se houver escrita; aqui conferimos que as leituras são só as esperadas.
    const caminhos = [...new Set(sb.calls.map((c) => `${c.method} ${c.path}`))];
    for (const c of caminhos) expect(c).toMatch(/^GET \/rest\/v1\/products$/);
  });
});

// Fixture base de todos os testes de navegador.
//
// Garantias de segurança (valem para todo teste que importa daqui):
// 1. Nenhuma requisição sai da máquina. Tudo que não é o servidor local é
//    interceptado: o Supabase recebe respostas falsas (mock) e o resto
//    (Google, fontes) é bloqueado. Nada é gravado na produção, nada é cobrado.
// 2. Em modo demonstração, nenhuma escrita (POST/PATCH/PUT/DELETE) pode ir
//    para o Supabase. Se o app tentar, o teste falha.
// 3. Erros de JavaScript na página (pageerror) fazem o teste falhar.
import { test as base, expect, type Page, type Route, type Request } from '@playwright/test';

export const SUPABASE_HOST = 'twgwikobhfzgiavxqxnh.supabase.co';

export type SbCall = {
  method: string;
  path: string;        // ex.: /rest/v1/products
  search: string;      // ex.: ?select=*
  body: string | null;
  headers: Record<string, string>;
};

export type SbReply = { status?: number; json?: unknown; headers?: Record<string, string> };
export type SbHandler = (call: SbCall) => SbReply | undefined | Promise<SbReply | undefined>;

export class SupabaseMock {
  calls: SbCall[] = [];
  blocked: string[] = [];
  private handlers: SbHandler[] = [];
  /** Escritas são permitidas só quando o teste simula um usuário real. */
  allowWrites = false;

  /** Registra um tratador; o mais recente tem prioridade. */
  on(handler: SbHandler) { this.handlers.unshift(handler); }

  writes() { return this.calls.filter((c) => c.method !== 'GET' && c.method !== 'HEAD' && c.method !== 'OPTIONS'); }

  async reply(call: SbCall): Promise<SbReply> {
    for (const h of this.handlers) {
      const r = await h(call);
      if (r) return r;
    }
    return defaultReply(call);
  }
}

export const USUARIO_REAL = {
  id: '6f1c2b9a-0d4e-4c1b-9a77-2f5e8d3c1a00',
  email: 'teste.automatizado@exemplo.invalid',
  senha: 'SenhaTeste123',
  profile: {
    id: '6f1c2b9a-0d4e-4c1b-9a77-2f5e8d3c1a00', name: 'Teste Automatizado', city: 'Porto Alegre', state: 'RS',
    bio: '', rating: 0, rating_count: 0, avg_rating: 0, sales_count: 0, purchases_count: 0,
    initials: 'TA', color: '#2F6B4F', verified: false, joined: '2026-12-01', created_at: '2026-12-01T00:00:00Z',
    role: 'user', status: 'ativo',
  },
};

function b64url(obj: unknown) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

/**
 * Simula um usuário real no Supabase (falso, só no mock): o login por e-mail e
 * senha devolve uma sessão e o perfil é lido normalmente. Libera escritas no
 * mock, que registra tudo em sb.calls para o teste conferir.
 */
export function simularUsuarioReal(sb: SupabaseMock, user = USUARIO_REAL) {
  sb.allowWrites = true;
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp, iat: exp - 3600, session_id: 'teste' })}.assinatura-falsa`;
  const authUser = {
    id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email,
    email_confirmed_at: '2026-12-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: {},
    created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
  };
  sb.on((c) => {
    if (c.path === '/auth/v1/token' && c.search.includes('grant_type=password')) {
      const body = JSON.parse(c.body || '{}');
      if (body.email !== user.email || body.password !== user.senha) return undefined; // cai no padrão: 400
      return { status: 200, json: { access_token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'refresh-falso', user: authUser } };
    }
    if (c.path === '/auth/v1/user') return { status: 200, json: authUser };
    if (c.path === '/auth/v1/logout') return { status: 204, json: null };
    if (c.path === '/rest/v1/profiles' && c.method === 'GET' && c.search.includes(`id=eq.${user.id}`)) {
      return { status: 200, json: user.profile };
    }
    if (c.path.startsWith('/storage/v1/object/product-photos/') && c.method === 'POST') {
      const key = c.path.replace('/storage/v1/object/', '');
      return { status: 200, json: { Key: key, Id: 'id-falso' } };
    }
    return undefined;
  });
  return user;
}

function wantsSingleObject(call: SbCall) {
  return (call.headers['accept'] || '').includes('application/vnd.pgrst.object+json');
}

/** Resposta padrão: banco vazio, ninguém logado, nada é aceito. */
function defaultReply(call: SbCall): SbReply {
  if (call.path.startsWith('/rest/v1/')) {
    if (call.method === 'GET' || call.method === 'HEAD') {
      if (wantsSingleObject(call)) {
        return { status: 406, json: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'The result contains 0 rows', hint: null } };
      }
      return { status: 200, json: [] };
    }
    return { status: 201, json: [] };
  }
  if (call.path.startsWith('/auth/v1/')) {
    if (call.path === '/auth/v1/user') return { status: 401, json: { code: 401, msg: 'not authenticated' } };
    return { status: 400, json: { error: 'invalid_grant', error_description: 'Invalid login credentials' } };
  }
  if (call.path.startsWith('/storage/v1/')) return { status: 400, json: { error: 'mock', message: 'Storage desligado nos testes' } };
  if (call.path.startsWith('/functions/v1/')) return { status: 404, json: { error: 'Edge Functions desligadas nos testes' } };
  return { status: 404, json: {} };
}

function toCall(req: Request): SbCall {
  const u = new URL(req.url());
  return { method: req.method(), path: u.pathname, search: u.search, body: req.postData(), headers: req.headers() };
}

async function installNetworkGuard(page: Page, sb: SupabaseMock, baseURL: string) {
  const local = new URL(baseURL).host;
  await page.route('**/*', async (route: Route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.host === local) return route.continue();
    if (u.host === SUPABASE_HOST) {
      const call = toCall(req);
      if (req.method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: corsHeaders(req) });
      }
      sb.calls.push(call);
      const r = await sb.reply(call);
      return route.fulfill({
        status: r.status ?? 200,
        contentType: 'application/json',
        headers: { ...corsHeaders(req), ...(r.headers || {}) },
        body: JSON.stringify(r.json ?? null),
      });
    }
    // Google, fontes, qualquer outro host: bloqueado.
    sb.blocked.push(`${req.method()} ${u.host}${u.pathname}`);
    return route.abort('blockedbyclient');
  });
}

function corsHeaders(req: Request) {
  const origin = req.headers()['origin'] || '*';
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'access-control-expose-headers': 'content-range',
  };
}

// Mensagens de console esperadas porque a rede externa está bloqueada.
const IGNORED_CONSOLE: RegExp[] = [
  /Failed to load resource/i,
  /net::ERR_BLOCKED_BY_CLIENT/i,
  /accounts\.google\.com/i,
  /fonts\.(googleapis|gstatic)\.com/i,
  // Aviso conhecido do Chrome: X-Frame-Options em <meta> é ignorado (o app.js já tem proteção própria).
  /X-Frame-Options may only be set via an HTTP header/i,
];

type Fixtures = {
  sb: SupabaseMock;
  pageErrors: string[];
  app: AppHelper;
};

export class AppHelper {
  constructor(private page: Page) {}

  /** Abre uma rota (hash) com o site já inicializado. */
  async open(hash = '#/') {
    await this.page.goto('/index.html' + hash);
    await this.ready();
  }

  /** Lê o estado do app (STORE). */
  async store<T = any>(fn: string): Promise<T> {
    return this.page.evaluate(fn) as Promise<T>;
  }

  /** Espera o app renderizar alguma tela. */
  async ready() {
    await this.page.waitForFunction(() => {
      const el = document.getElementById('app');
      return !!el && el.children.length > 0 && typeof (window as any).render === 'function';
    });
  }

  /** Navega por hash sem recarregar a página. */
  async go(hash: string) {
    const before = await this.page.evaluate(() => location.hash);
    await this.page.evaluate((h) => { location.hash = h; }, hash);
    if (before !== hash) await this.page.waitForFunction((b) => location.hash !== b, before);
    await this.page.waitForTimeout(50);
  }

  /** Entra como um usuário de demonstração (dados locais, sem Supabase). */
  async loginDemo(id: string, next = '/') {
    await this.open('#/login?next=' + encodeURIComponent(next));
    // Já logado (troca de conta no meio do teste): a tela de login mostra
    // "Você já está na sua conta"; usa "Entrar com outra conta".
    const trocar = this.page.locator('[data-action="switch-account"]');
    if (await trocar.count()) {
      await trocar.click();
      await this.page.waitForFunction(() => typeof STORE !== 'undefined' && !!STORE && !STORE.currentUserId);
    }
    await this.page.locator(`[data-action="quick-login"][data-id="${id}"]`).click();
    await this.page.waitForFunction((uid) => typeof STORE !== 'undefined' && !!STORE && STORE.currentUserId === uid, id);
  }

  /** Entra pelo formulário de e-mail e senha (Supabase simulado). */
  async loginReal(email: string, senha: string, next = '/') {
    await this.open('#/login?next=' + encodeURIComponent(next));
    const form = this.page.locator('form[data-form="login"]');
    await form.locator('input[name="email"]').fill(email);
    await form.locator('input[name="password"]').fill(senha);
    await form.locator('button[type="submit"]').click();
  }

  async toastText() {
    const t = this.page.locator('#toast-root').last();
    await expect(t).not.toBeEmpty();
    return (await t.innerText()).trim();
  }
}

export const test = base.extend<Fixtures>({
  sb: async ({}, use) => { await use(new SupabaseMock()); },

  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e && (e.stack || e.message) || e)));
    // render() captura exceções das telas e só faz console.error: tratamos
    // como erro também. Ruído de rede bloqueada de propósito é ignorado.
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (IGNORED_CONSOLE.some((re) => re.test(text))) return;
      errors.push('console.error: ' + text);
    });
    await use(errors);
  },

  app: async ({ page, sb, pageErrors, baseURL }, use, testInfo) => {
    await installNetworkGuard(page, sb, baseURL!);
    // Começa sempre com localStorage limpo (estado de demonstração novo).
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('__gg_test_started')) {
        try { localStorage.clear(); } catch (e) { /* ignore */ }
        sessionStorage.setItem('__gg_test_started', '1');
      }
    });
    await use(new AppHelper(page));

    // Verificações que valem para todo teste:
    expect(pageErrors, 'erros de JavaScript na página').toEqual([]);
    if (!sb.allowWrites) {
      expect(sb.writes().map((w) => `${w.method} ${w.path}`), 'escritas no Supabase em modo demonstração').toEqual([]);
    }
    if (testInfo.status !== testInfo.expectedStatus) {
      await testInfo.attach('supabase-calls.json', { body: JSON.stringify(sb.calls, null, 2), contentType: 'application/json' });
    }
  },
});

export { expect };
export type { Page } from '@playwright/test';

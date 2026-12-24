// Regras estáticas do repositório (rodam sem navegador e sem rede).
// Protegem decisões de segurança que não podem ser desfeitas sem querer.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const HTML_FILES = ['index.html', 'privacidade.html', 'termos.html'];
const APP = read('app.js');
const INDEX = read('index.html');

describe('JavaScript do site', () => {
  test('app.js é JavaScript válido', () => {
    assert.doesNotThrow(() => new vm.Script(APP, { filename: 'app.js' }));
  });

  test('templates não usam handlers inline (on*=), a CSP bloquearia', () => {
    const hits = APP.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /<[^>]*\son[a-z]+\s*=/i.test(l));
    assert.deepEqual(hits.map(([n]) => `app.js:${n}`), []);
  });

  test('profiles nunca é lido com select("*") (e-mail e telefone são privados)', () => {
    assert.doesNotMatch(APP, /from\(\s*['"]profiles['"]\s*\)\s*\.select\(\s*['"]\*['"]/);
    const cols = (APP.match(/const PROFILE_PUBLIC_COLUMNS\s*=\s*'([^']+)'/) || [])[1];
    assert.ok(cols, 'PROFILE_PUBLIC_COLUMNS existe');
    for (const proibida of ['email', 'phone', 'telefone', 'cpf']) {
      assert.ok(!cols.split(',').includes(proibida), `coluna ${proibida} não pode estar em PROFILE_PUBLIC_COLUMNS`);
    }
  });

  test('app.js nunca grava pedido direto no banco (pedido nasce no servidor)', () => {
    assert.doesNotMatch(APP, /from\(\s*['"]orders['"]\s*\)\s*\.(insert|upsert|update|delete)\b/);
  });

  test('o cliente usa só a chave publicável (nunca a service role)', () => {
    const key = (APP.match(/const SUPABASE_KEY\s*=\s*'([^']+)'/) || [])[1];
    assert.ok(key && key.startsWith('sb_publishable_'), 'SUPABASE_KEY deve ser a chave sb_publishable_');
    assert.doesNotMatch(APP, /service_role|sb_secret_/);
  });
});

describe('HTML e CSP', () => {
  const csp = (INDEX.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1];

  test('index.html tem CSP', () => { assert.ok(csp, 'meta CSP ausente'); });

  test("script-src não tem 'unsafe-inline' nem 'unsafe-eval'", () => {
    const scriptSrc = (csp.match(/script-src ([^;]+)/) || [])[1] || '';
    assert.ok(scriptSrc, 'script-src ausente');
    assert.doesNotMatch(scriptSrc, /'unsafe-inline'|'unsafe-eval'|\*/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /base-uri 'self'/);
  });

  test('connect-src não libera data: (motivo do bug de upload de fotos de dez/2026)', () => {
    const connect = (csp.match(/connect-src ([^;]+)/) || [])[1] || '';
    assert.doesNotMatch(connect, /(^|\s)data:/);
  });

  for (const f of HTML_FILES) {
    test(`${f}: sem <script> inline e sem atributos on*=`, () => {
      const html = read(f);
      const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(([, attrs, body]) => !/\ssrc=/.test(attrs) || body.trim());
      assert.equal(inline.length, 0, 'script inline encontrado');
      assert.doesNotMatch(html, /<[^>]*\son[a-z]+\s*=/i);
    });

    test(`${f}: todo arquivo local referenciado existe`, () => {
      const html = read(f);
      const refs = [...html.matchAll(/\s(?:src|href)="([^"#]+)"/g)].map((m) => m[1])
        .filter((u) => !/^(https?:|mailto:|tel:|data:|\/\/)/.test(u));
      for (const r of refs) {
        const file = r.split('?')[0];
        assert.ok(fs.existsSync(path.join(ROOT, file)), `${f} referencia ${r}, que não existe`);
      }
    });
  }

  test('index.html carrega app.js com ?v= (cache) e o supabase-js de vendor/', () => {
    assert.match(INDEX, /<script src="app\.js\?v=\d+"><\/script>/);
    const vendor = (INDEX.match(/<script src="(vendor\/supabase-js-[\d.]+\.js)"><\/script>/) || [])[1];
    assert.ok(vendor && fs.existsSync(path.join(ROOT, vendor)), 'supabase-js servido de vendor/');
  });
});

describe('publicação (workflow)', () => {
  test('todo arquivo que o site usa entra no pacote publicado', () => {
    const wf = read('.github/workflows/testes-e-deploy.yml');
    const linhas = wf.split('\n').filter((l) => /^\s*cp\s/.test(l) && l.includes('_site'));
    const publicados = linhas.flatMap((l) => l.trim().split(/\s+/).filter((t) => t !== 'cp' && t !== '-r' && !t.startsWith('_site')));
    const usados = new Set(['index.html']);
    for (const f of HTML_FILES) {
      usados.add(f);
      for (const m of read(f).matchAll(/\s(?:src|href)="([^"#?]+)/g)) {
        const u = m[1];
        if (!/^(https?:|mailto:|tel:|data:|\/\/)/.test(u) && u !== '/') usados.add(u.replace(/^\.?\//, ''));
      }
    }
    for (const m of APP.matchAll(/['"`](img\/[a-z0-9_-]+\.webp)/g)) usados.add(m[1]);
    const faltando = [...usados].filter((u) => !publicados.some((p) => u === p || u.startsWith(p.replace(/\/?$/, '/'))));
    assert.deepEqual(faltando, []);
    assert.ok(publicados.includes('CNAME'), 'CNAME mantém o domínio gimmegolf.com.br');
  });
});

describe('banco (SQL)', () => {
  const sqlFiles = ['schema.sql', ...fs.readdirSync(path.join(ROOT, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort().map((f) => `supabase/migrations/${f}`)];
  const SQL = sqlFiles.map(read).join('\n').toLowerCase();

  test('toda tabela criada tem RLS ligado', () => {
    const tabelas = [...SQL.matchAll(/create table (?:if not exists )?(?:public\.)?([a-z_]+)/g)].map((m) => m[1]);
    assert.ok(tabelas.length > 5);
    const semRls = tabelas.filter((t) => !new RegExp(`alter table (?:public\\.)?${t} enable row level security`).test(SQL));
    assert.deepEqual(semRls, []);
  });

  test('nenhuma política de escrita é aberta para todos (using/with check true)', () => {
    const politicas = [...SQL.matchAll(/create policy[\s\S]*?;/g)].map((m) => m[0]);
    const abertas = politicas.filter((p) => /for (insert|update|delete|all)/.test(p) && /(using|with check)\s*\(\s*true\s*\)/.test(p));
    assert.deepEqual(abertas, []);
  });

  test('navegador não escreve em orders: nenhuma policy de escrita sobra no fim das migrações', () => {
    // Repassa schema.sql e as migrações em ordem, aplicando create/drop policy.
    const ativas = new Map();
    for (const m of SQL.matchAll(/(create|drop) policy (?:if exists )?"([^"]+)"\s+on (?:public\.)?([a-z_]+)([\s\S]*?);/g)) {
      const [, acao, nome, tabela, resto] = m;
      if (tabela !== 'orders') continue;
      if (acao === 'drop') ativas.delete(nome);
      else ativas.set(nome, (resto.match(/for (select|insert|update|delete|all)/) || [, 'all'])[1]);
    }
    const escrita = [...ativas].filter(([, cmd]) => cmd !== 'select').map(([n]) => n);
    assert.deepEqual(escrita, []);
    assert.match(SQL, /revoke insert, update, delete[^;]*on public\.orders from anon, authenticated/);
  });

  test('migrações numeradas em sequência, sem número repetido', () => {
    const nums = fs.readdirSync(path.join(ROOT, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).map((f) => f.slice(0, 3));
    assert.equal(new Set(nums).size, nums.length);
  });
});

describe('segredos', () => {
  test('nenhum segredo commitado', () => {
    const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
      .filter((f) => f && !f.startsWith('vendor/') && !f.startsWith('docs/mobile') && !/\.(webp|png|jpg|jpeg|svg|ico)$/.test(f) && fs.existsSync(path.join(ROOT, f)));
    const padroes = [
      [/sb_secret_[A-Za-z0-9_-]{10,}/, 'chave secreta do Supabase'],
      [/eyJhbGciOi[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*c2VydmljZV9yb2xl/, 'JWT service_role'],
      [/\bsk_live_[A-Za-z0-9]{10,}/, 'chave de produção de pagamento'],
      [/\bAPP_USR-\d{6,}/, 'token de produção do Mercado Pago'],
      [/\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}/, 'chave do Resend'],
      [/-----BEGIN (RSA |EC )?PRIVATE KEY-----/, 'chave privada'],
    ];
    const achados = [];
    for (const f of files) {
      const txt = fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const [re, nome] of padroes) if (re.test(txt)) achados.push(`${f}: ${nome}`);
    }
    assert.deepEqual(achados, []);
  });

  test('.env fica fora do git', () => {
    const gi = read('.gitignore');
    assert.match(gi, /^\.env$/m);
  });
});

describe('cache do app.js', () => {
  // No CI, CACHE_BUST_BASE aponta para o commit de comparação (base do PR ou o
  // commit anterior no main). Se app.js mudou, o ?v= do index.html tem que mudar.
  const base = process.env.CACHE_BUST_BASE;
  test('mudou app.js ⇒ aumentou o ?v= no index.html', { skip: !base && 'CACHE_BUST_BASE não definido (roda no CI)' }, () => {
    const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
    let changed;
    try { changed = git('diff', '--name-only', `${base}...HEAD`).split('\n'); } catch { changed = git('diff', '--name-only', base, 'HEAD').split('\n'); }
    if (!changed.includes('app.js')) return;
    const vAntes = Number((git('show', `${base}:index.html`).match(/app\.js\?v=(\d+)/) || [])[1]);
    const vAgora = Number((INDEX.match(/app\.js\?v=(\d+)/) || [])[1]);
    assert.ok(vAgora > vAntes, `app.js mudou mas o ?v= continua ${vAgora} (era ${vAntes}). Aumente em index.html.`);
  });
});

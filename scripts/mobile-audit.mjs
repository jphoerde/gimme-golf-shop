// Uso: node scripts/mobile-audit.mjs <urlBase> [saida.json]
// Ex.: node scripts/mobile-audit.mjs file:///caminho/index.html docs/mobile-audit.json
// Requer: npm i -D playwright (ou usar o Playwright já instalado).
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.argv[2];
const OUT = process.argv[3] || 'mobile-audit.json';
// Rotas por hash e o usuario de demonstracao com que cada uma abre (null = visitante).
// Ajuste se o roteamento ou o login do site forem outros.
const R = (route, user = null) => ({ route, user });
const ROUTES = [
  R('#/'), R('#/busca'), R('#/busca?cat=taco'), R('#/busca?cat=bola'), R('#/busca?cat=sapato'),
  R('#/produto/t001'), R('#/produto/b001'), R('#/fitting'), R('#/login'), R('#/cadastro'),
  R('#/como-funciona'), R('#/loja/joao'),
  R('#/favoritos', 'joao'), R('#/compras', 'joao'), R('#/checkout/t002', 'joao'),
  R('#/vendedor', 'joao'), R('#/vendedor/anuncios', 'joao'), R('#/vendedor/cadastrar', 'joao'),
  R('#/vendedor/cadastrar/taco', 'joao'), R('#/vendedor/vendas', 'joao'), R('#/perfil', 'joao'),
  R('#/admin', 'admin'), R('#/admin/pedidos', 'admin'), R('#/admin/anuncios', 'admin'),
  R('#/admin/usuarios', 'admin'), R('#/admin/moderacao', 'admin'),
  R('#/admin/financeiro', 'admin'), R('#/admin/auditoria', 'admin'),
];
const VIEWPORTS = [
  { name: 'iphone-se-320', width: 320, height: 568 },
  { name: 'android-360', width: 360, height: 780 },
  { name: 'iphone-390', width: 390, height: 844 },
  { name: 'iphone-max-430', width: 430, height: 932 },
  { name: 'ipad-mini-768', width: 768, height: 1024 },
];
const MIN_TAP = 44, MIN_FONT = 12, MIN_INPUT_FONT = 16;

// Roda dentro da página: devolve os problemas encontrados.
function inspect({ MIN_TAP, MIN_FONT, MIN_INPUT_FONT }) {
  const vw = document.documentElement.clientWidth;
  const sel = (el) => {
    const id = el.id ? '#' + el.id : '';
    const cls = [...el.classList].slice(0, 2).map((c) => '.' + c).join('');
    return el.tagName.toLowerCase() + id + cls;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const inScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true;
    }
    return false;
  };
  const out = { pageOverflow: document.documentElement.scrollWidth - vw, overflowing: [], smallTargets: [], smallText: [], smallInputs: [], hoverOnly: [] };

  // 1. Elementos que passam da borda direita fora de um scroller proprio.
  document.querySelectorAll('body *').forEach((el) => {
    if (!visible(el) || inScroller(el)) return;
    if (getComputedStyle(el).position === 'fixed') return;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1) out.overflowing.push({ el: sel(el), right: Math.round(r.right), text: (el.innerText || '').slice(0, 40) });
  });
  out.overflowing = out.overflowing.slice(0, 15);

  // 2. Alvos de toque pequenos (links dentro de texto corrido ficam de fora).
  document.querySelectorAll('a[href],button,[role=button],[data-nav],[data-action],input:not([type=hidden]),select,textarea,summary,label.radio-card,label.chip,.chip').forEach((el) => {
    if (!visible(el)) return;
    const r = el.getBoundingClientRect();
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
    if (inline) return;
    if (r.width < MIN_TAP || r.height < MIN_TAP) out.smallTargets.push({ el: sel(el), w: Math.round(r.width), h: Math.round(r.height), text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30) });
  });
  out.smallTargets = out.smallTargets.slice(0, 40);

  // 3. Texto abaixo do minimo legivel.
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode, t = n.textContent.trim();
    if (!t || !n.parentElement || !visible(n.parentElement)) continue;
    const fs = parseFloat(getComputedStyle(n.parentElement).fontSize);
    if (fs < MIN_FONT) { const k = sel(n.parentElement) + fs; if (!seen.has(k)) { seen.add(k); out.smallText.push({ el: sel(n.parentElement), px: fs, text: t.slice(0, 30) }); } }
  }
  out.smallText = out.smallText.slice(0, 30);

  // 4. Campos com fonte menor que 16px (o iOS da zoom ao focar).
  document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]),select,textarea').forEach((el) => {
    if (!visible(el)) return;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < MIN_INPUT_FONT) out.smallInputs.push({ el: sel(el), px: fs, name: el.name || el.id || '' });
  });

  // 5. Regras :hover fora de @media (hover:hover): em toque o estado fica preso apos o tap.
  const hoverRules = [];
  const walk = (rules, guarded) => {
    for (const r of rules) {
      if (r.type === CSSRule.MEDIA_RULE) walk(r.cssRules, guarded || /hover:\s*hover|pointer:\s*fine/.test(r.conditionText));
      else if (r.selectorText && r.selectorText.includes(':hover') && !guarded) hoverRules.push(r.selectorText.slice(0, 80));
    }
  };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules, false); } catch (e) {} }
  out.hoverOnly = [...new Set(hoverRules)].length;
  return out;
}

const browser = await chromium.launch();
const report = [];
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: vp.width < 700, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/, (r) => r.abort());
  // Mock Supabase so app boots without network; inject before page scripts run
  await ctx.addInitScript(() => {
    const noopClient = {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        signInWithPassword: async () => ({ data: null, error: { message: 'offline' } }),
        signUp: async () => ({ data: null, error: { message: 'offline' } }),
        signOut: async () => ({}),
        resetPasswordForEmail: async () => ({}),
      },
      from: () => ({
        select: function() { return this; },
        eq: function() { return this; },
        neq: function() { return this; },
        or: function() { return this; },
        single: async () => ({ data: null, error: null }),
        then: (fn) => Promise.resolve({ data: [], error: null }).then(fn),
        insert: async () => ({ data: null, error: null }),
        upsert: async () => ({ data: null, error: null }),
        update: function() { return this; },
        delete: function() { return this; },
      }),
    };
    window.supabase = { createClient: () => noopClient };
  });
  await page.goto(BASE);
  // Wait for the app to initialize (initStoreAsync calls render() which populates #app)
  await page.waitForFunction(() => {
    const app = document.getElementById('app');
    return app && app.children.length > 0;
  }, { timeout: 15000 });
  // Seed the store with known state so STORE is definitely accessible
  await page.waitForTimeout(500);
  for (const { route, user } of ROUTES) {
    await page.evaluate(([h, u]) => {
      if (typeof STORE !== 'undefined') { STORE.currentUserId = u; if (typeof saveState === 'function') saveState(); }
      location.hash = h; if (typeof render === 'function') render();
    }, [route, user]);
    await page.waitForTimeout(400);
    const res = await page.evaluate(inspect, { MIN_TAP, MIN_FONT, MIN_INPUT_FONT });
    report.push({ viewport: vp.name, route, ...res, pageErrors: errors.splice(0) });
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(OUT, JSON.stringify(report, null, 1));

// Resumo no terminal, ordenado por gravidade.
const bad = report.filter((r) => r.pageOverflow > 0);
console.log('\nRotas com rolagem horizontal da pagina:', bad.length);
bad.slice(0, 20).forEach((r) => console.log('  ', r.viewport, r.route, '+' + r.pageOverflow + 'px', r.overflowing[0] ? r.overflowing[0].el : ''));
const sum = (k) => report.reduce((n, r) => n + (Array.isArray(r[k]) ? r[k].length : 0), 0);
console.log('Alvos de toque menores que 44px:', sum('smallTargets'));
console.log('Textos menores que 12px:', sum('smallText'));
console.log('Campos com fonte menor que 16px:', sum('smallInputs'));
console.log('Erros de JavaScript:', report.reduce((n, r) => n + r.pageErrors.length, 0));
console.log('Detalhes em', OUT);

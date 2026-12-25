// Testes de unidade da lógica do app.js, rodando dentro da página real
// (o app é um script único; as funções de topo são globais).
import { test, expect } from '../support/fixtures';

test.beforeEach(async ({ app }) => { await app.open('#/'); });

test.describe('formatação', () => {
  test('money formata em reais', async ({ page }) => {
    // Normaliza espaços (o Intl pode usar espaço não separável).
    const m = (v: number) => page.evaluate((x) => (window as any).money(x).replace(/\s/g, ' '), v);
    expect(await m(1850)).toBe('R$ 1.850,00');
    expect(await m(0.5)).toBe('R$ 0,50');
    expect(await m(1234567.891)).toBe('R$ 1.234.567,89');
  });

  test('escapeHtml escapa os cinco caracteres perigosos', async ({ page }) => {
    const out = await page.evaluate(() => (window as any).escapeHtml(`<a href="x" onclick='y'>&</a>`));
    expect(out).toBe('&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
    expect(await page.evaluate(() => (window as any).escapeHtml(null))).toBe('');
  });

  test('slugify remove acentos e símbolos', async ({ page }) => {
    expect(await page.evaluate(() => (window as any).slugify('Vista geral — Cabeça!'))).toBe('vista-geral-cabeca');
  });
});

test.describe('sanitização de dados do banco (anti-XSS)', () => {
  test('neutralizeText troca caracteres que abrem tag ou atributo', async ({ page }) => {
    const out = await page.evaluate(() => (window as any).neutralizeText(`<img src=x onerror="alert(1)">'\``));
    expect(out).not.toMatch(/[<>"'`]/);
  });

  test('deepNeutralize ignora __proto__ e limita profundidade', async ({ page }) => {
    const r = await page.evaluate(() => {
      const obj = JSON.parse('{"a":"<b>","__proto__":{"polluted":true},"n":{"m":["\\"x"]}}');
      const out = (window as any).deepNeutralize(obj);
      return { a: out.a, polluted: ({} as any).polluted, protoKey: Object.prototype.hasOwnProperty.call(out, '__proto__'), m: out.n.m[0] };
    });
    expect(r.a).toBe('‹b›');
    expect(r.polluted).toBeUndefined();
    expect(r.protoKey).toBe(false);
    expect(r.m).toBe('″x');
  });

  test('safePhotoHtml só aceita imagens de origem conhecida', async ({ page }) => {
    const r = await page.evaluate(() => {
      const f = (window as any).safePhotoHtml;
      return {
        local: f('<span class="plate"><img src="img/driver_a.webp" alt="x"></span>'),
        storage: f('<img src="https://twgwikobhfzgiavxqxnh.supabase.co/storage/v1/object/public/product-photos/u/1.jpg" alt="a">'),
        externo: f('<img src="https://evil.example/x.png">'),
        js: f('<img src="javascript:alert(1)">'),
        onerror: f('<img src="img/driver_a.webp" onerror="alert(1)" alt="x">'),
        altMalicioso: (() => {
          const html = f('<img src="img/driver_a.webp" alt="&quot; onload=alert(1)">');
          const box = document.createElement('div'); box.innerHTML = html;
          const img = box.querySelector('img')!;
          return { attrs: img.getAttributeNames().sort() };
        })(),
        naoString: f({}),
      };
    });
    expect(r.local).toContain('src="img/driver_a.webp"');
    expect(r.storage).toContain('product-photos/u/1.jpg');
    expect(r.externo).toBeNull();
    expect(r.js).toBeNull();
    expect(r.onerror).not.toContain('onerror');
    expect(r.altMalicioso.attrs).toEqual(['alt', 'decoding', 'loading', 'src']);
    expect(r.naoString).toBeNull();
  });

  test('sanitizeDbProduct rejeita id inválido e neutraliza campos', async ({ page }) => {
    const r = await page.evaluate(() => {
      const f = (window as any).sanitizeDbProduct;
      const bad = f({ id: '"><script>', seller_id: 'x', status: 'ativo', price: 10, data: {} });
      const ok = f({ id: 'p123', seller_id: '0b3f1c2e-1111-2222-3333-444455556666', status: 'ativo', price: '199.9',
        data: { brand: 'Ping', model: '<script>alert(1)</script>', photos: ['<img src="https://evil.example/a.png">'] } });
      return { bad, model: ok.model, price: ok.price, seller: ok.sellerId, photos: ok.photos.join('') };
    });
    expect(r.bad).toBeNull();
    expect(r.model).not.toContain('<');
    expect(r.price).toBe(199.9);
    expect(r.seller).toBe('0b3f1c2e-1111-2222-3333-444455556666');
    expect(r.photos).not.toContain('evil.example');
  });

  test('sbProfileToUser não aceita role arbitrário nem cor fora do padrão', async ({ page }) => {
    const r = await page.evaluate(() => {
      const f = (window as any).sbProfileToUser;
      return {
        superuser: f({ id: 'u1', name: 'A', role: 'superadmin', color: 'red;background:url(x)' }),
        admin: f({ id: 'u2', name: 'B', role: 'admin', color: '#123456', verified: 'true' }),
        nome: f({ id: 'u3', name: '<b>Zé</b>', initials: '<i>' }),
      };
    });
    expect(r.superuser.role).toBe('user');
    expect(r.superuser.color).toBe('#1B3B2C');
    expect(r.admin.role).toBe('admin');
    expect(r.admin.color).toBe('#123456');
    expect(r.admin.verified).toBe(false); // só true booleano conta
    expect(r.nome.name).not.toContain('<');
    expect(r.nome.initials).toMatch(/^[\p{L}\p{N}]{1,3}$/u);
  });

  test('safeNextPath bloqueia redirecionamento para fora do site', async ({ page }) => {
    const r = await page.evaluate(() => {
      const f = (window as any).safeNextPath;
      return [f('/perfil'), f('//evil.example'), f('https://evil.example'), f(undefined)];
    });
    expect(r).toEqual(['/perfil', '/', '/', '/']);
  });

  test('isRealUser distingue usuário de demonstração de UUID', async ({ page }) => {
    const r = await page.evaluate(() => {
      const f = (window as any).isRealUser;
      return [f('joao'), f('0b3f1c2e-1111-2222-3333-444455556666'), f(null)];
    });
    expect(r).toEqual([false, true, false]);
  });

  test('dataUrlToBlob decodifica sem fetch (CSP bloqueia fetch de data:)', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const blob = (window as any).dataUrlToBlob('data:image/jpeg;base64,' + btoa('abc'));
      return { type: blob.type, text: await blob.text() };
    });
    expect(r).toEqual({ type: 'image/jpeg', text: 'abc' });
  });
});

test.describe('busca e filtros', () => {
  test('filterAndSort filtra por categoria, marca, preço e ordena', async ({ page }) => {
    const r = await page.evaluate(() => {
      const f = (window as any).filterAndSort;
      const P = (s: string) => new URLSearchParams(s);
      const tacos = f(P('cat=taco'));
      const tm = f(P('cat=taco&brand=TaylorMade'));
      const faixa = f(P('priceMin=1000&priceMax=2000'));
      const asc = f(P('sort=menor-preco')).map((p: any) => p.price);
      const desc = f(P('sort=maior-preco')).map((p: any) => p.price);
      const q = f(P('q=stealth'));
      return {
        soTacos: tacos.every((p: any) => p.category === 'taco') && tacos.length > 0,
        soTM: tm.length > 0 && tm.every((p: any) => p.brand === 'TaylorMade'),
        faixa: faixa.every((p: any) => p.price >= 1000 && p.price <= 2000),
        asc: asc.every((v: number, i: number) => i === 0 || asc[i - 1] <= v),
        desc: desc.every((v: number, i: number) => i === 0 || desc[i - 1] >= v),
        q: q.map((p: any) => p.model),
        semInativos: f(P('')).every((p: any) => p.status === 'ativo'),
      };
    });
    expect(r.soTacos).toBe(true);
    expect(r.soTM).toBe(true);
    expect(r.faixa).toBe(true);
    expect(r.asc).toBe(true);
    expect(r.desc).toBe(true);
    expect(r.q).toContain('Stealth 2');
    expect(r.semInativos).toBe(true);
  });

  test('toggleParamHref liga e desliga um valor do filtro', async ({ page }) => {
    const r = await page.evaluate(() => {
      const f = (window as any).toggleParamHref;
      const on = f(new URLSearchParams('cat=taco'), 'brand', 'Ping');
      const off = f(new URLSearchParams('cat=taco&brand=Ping'), 'brand', 'Ping');
      return { on, off };
    });
    expect(r.on).toBe('#/busca?cat=taco&brand=Ping');
    expect(r.off).toBe('#/busca?cat=taco');
  });
});

test.describe('fitting online', () => {
  test('derivações de flex, comprimento e loft seguem as faixas', async ({ page }) => {
    const r = await page.evaluate(() => {
      const w = window as any;
      const base = w.defaultFittingData();
      return {
        flex100: w.fittingDeriveFlex({ ...base, iron7Distance: 100 }).flex,
        flex130: w.fittingDeriveFlex({ ...base, iron7Distance: 130 }).flex,
        flex150: w.fittingDeriveFlex({ ...base, iron7Distance: 150 }).flex,
        flex170: w.fittingDeriveFlex({ ...base, iron7Distance: 170 }).flex,
        flexIdoso: w.fittingDeriveFlex({ ...base, iron7Unknown: true, age: 65 }).flex,
        len165: w.fittingDeriveLength({ heightCm: 165 }).offset,
        len180: w.fittingDeriveLength({ heightCm: 180 }).offset,
        len195: w.fittingDeriveLength({ heightCm: 195 }).offset,
        loftMaisAlta: w.fittingDeriveLoft({ ...base, ballFlightCurrent: 'baixa', ballFlightDesired: 'alta' }).lancamento,
        loftMaisBaixa: w.fittingDeriveLoft({ ...base, ballFlightCurrent: 'alta', ballFlightDesired: 'baixa' }).lancamento,
        putterSeq: w.fittingStepSequence({ ...base, tipos: ['putter'] }),
        driverSeq: w.fittingStepSequence({ ...base, tipos: ['driver'] }),
      };
    });
    expect([r.flex100, r.flex130, r.flex150, r.flex170]).toEqual(['Senior', 'Regular', 'Stiff', 'X-Stiff']);
    expect(r.flexIdoso).toBe('Senior');
    expect([r.len165, r.len180, r.len195]).toEqual([-1, 0, 2]);
    expect(r.loftMaisAlta).toBe('médio-alto');
    expect(r.loftMaisBaixa).toBe('baixo');
    expect(r.putterSeq).toEqual(['tipos', 'sobre', 'handicap', 'prioridade']);
    expect(r.driverSeq).toEqual(['tipos', 'sobre', 'handicap', 'distancia', 'altura-bola', 'prioridade']);
  });

  test('nota de aderência: mão diferente exclui, encaixe perfeito dá 100', async ({ page }) => {
    const r = await page.evaluate(() => {
      const w = window as any;
      const profile = { tipos: ['driver'], hand: 'Destro', flex: 'Stiff', lengthOffset: 0, headCategory: 'Players', loftMin: 9, loftMax: 10.5 };
      const perfeito = { type: 'Driver', hand: 'Destro', flex: 'Stiff', headCategory: 'Players', length: '45"', loft: '10°' };
      const canhoto = { ...perfeito, hand: 'Canhoto' };
      const vizinho = { ...perfeito, flex: 'Regular', headCategory: 'Players Distance' };
      return {
        perfeito: w.scoreListingAgainstProfile(perfeito, profile).score,
        canhoto: w.scoreListingAgainstProfile(canhoto, profile),
        vizinho: w.scoreListingAgainstProfile(vizinho, profile).score,
        lenPadrao: w.parseListingLengthOffset({ type: 'Driver', length: 'Padrão +0,5"' }),
        lenPol: w.parseListingLengthOffset({ type: 'Driver', length: '46"' }),
        lenVazio: w.parseListingLengthOffset({ type: 'Driver', length: '' }),
      };
    });
    expect(r.perfeito).toBe(100);
    expect(r.canhoto).toBeNull();
    expect(r.vizinho).toBeLessThan(r.perfeito);
    expect(r.vizinho).toBeGreaterThan(0);
    expect(r.lenPadrao).toEqual({ offset: 1, known: true });
    expect(r.lenPol).toEqual({ offset: 2, known: true });
    expect(r.lenVazio).toEqual({ offset: 0, known: false });
  });
});

test.describe('pedidos, rastreio e dinheiro', () => {
  test('eventos dos Correios viram o status interno certo', async ({ page }) => {
    const r = await page.evaluate(() => {
      const f = (window as any).mapCorreiosEventToInternalStatus;
      return [
        f('Objeto postado'), f('Objeto em trânsito - por favor aguarde'), f('Objeto saiu para entrega ao destinatário'),
        f('Objeto entregue ao destinatário'), f('Tentativa de entrega não efetuada - destinatário ausente'), f('Qualquer outra coisa'),
      ];
    });
    expect(r).toEqual(['ENVIADO', 'EM_TRANSITO', 'SAIU_PARA_ENTREGA', 'ENTREGUE', 'PROBLEMA_NA_ENTREGA', null]);
  });

  test('entrega abre o período de proteção e a liberação automática só vem depois do prazo', async ({ page }) => {
    const r = await page.evaluate(() => {
      const w = window as any;
      const o: any = { orderStatus: 'saiu_para_entrega' };
      w.applyTrackingStatusToOrder(o, 'ENTREGUE', new Date().toISOString());
      const depoisDaEntrega = o.orderStatus;
      w.checkAutoRelease(o);
      const antesDoPrazo = o.orderStatus;
      o.protectionDeadline = new Date(Date.now() - 1000).toISOString();
      w.checkAutoRelease(o);
      return { depoisDaEntrega, antesDoPrazo, depoisDoPrazo: o.orderStatus, motivo: o.paymentReleaseReason };
    });
    expect(r.depoisDaEntrega).toBe('protecao');
    expect(r.antesDoPrazo).toBe('protecao');
    expect(r.depoisDoPrazo).toBe('concluido');
    expect(r.motivo).toBe('liberacao_automatica');
  });

  test('comissão incide só sobre o preço; frete vai inteiro ao vendedor', async ({ page }) => {
    const r = await page.evaluate(() => {
      const w = window as any;
      const o = { price: 1000, freight: 32, feeRate: 0.1 };
      return { fee: w.admFee(o), payout: w.admPayout(o), paid: w.admPaid(o) };
    });
    expect(r).toEqual({ fee: 100, payout: 932, paid: 1032 });
  });

  test('sameCity ignora acento e maiúsculas', async ({ page }) => {
    const r = await page.evaluate(() => (window as any).sameCity('São Paulo', 'sp', 'sao paulo', 'SP'));
    expect(r).toBe(true);
  });
});

test.describe('dados de demonstração', () => {
  test('todo produto de demonstração tem vendedor, preço e fotos válidas', async ({ page }) => {
    const problemas = await page.evaluate(() => {
      const w = window as any;
      const out: string[] = [];
      for (const p of ALL_PRODUCTS) {
        if (!SELLERS.find((s: any) => s.id === p.sellerId)) out.push(`${p.id}: vendedor ${p.sellerId} não existe`);
        if (!(p.price > 0)) out.push(`${p.id}: preço inválido`);
        if (!p.photos?.length || p.photos.some((h: string) => !w.safePhotoHtml(h))) out.push(`${p.id}: foto inválida`);
        if (!['taco', 'bola', 'sapato'].includes(p.category)) out.push(`${p.id}: categoria ${p.category}`);
      }
      const ids = ALL_PRODUCTS.map((p: any) => p.id);
      if (new Set(ids).size !== ids.length) out.push('ids de produto repetidos');
      return out;
    });
    expect(problemas).toEqual([]);
  });

  test('marcas de taco incluem as marcas extras, sem FootJoy e Nike, e as de bola/sapato não mudaram', async ({ page }) => {
    // BRANDS/TACO_BRANDS são const de topo: não ficam em window, então lemos pelo nome.
    const viaNome = await page.evaluate('({ taco: TACO_BRANDS, base: BRANDS })') as { taco: string[]; base: string[] };
    for (const m of ['PXG', 'LAB Golf', 'Scotty Cameron', 'Cleveland', 'Wilson', 'Odyssey', 'Bettinardi']) {
      expect(viaNome.taco).toContain(m);
      expect(viaNome.base).not.toContain(m);
    }
    // FootJoy e Nike ficam só para bolas/sapatos: não fazem tacos (teste de usabilidade 24/12).
    for (const m of viaNome.base) {
      if (m === 'FootJoy' || m === 'Nike') expect(viaNome.taco).not.toContain(m);
      else expect(viaNome.taco).toContain(m);
    }
  });
});

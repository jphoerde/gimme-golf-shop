// Edge Function create-order: autenticação, validação, reserva e valores.
// Supabase e pagamento são falsos (ver tests/unit/support).
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore módulo JS de apoio
import { resetSb } from './support/fake-supabase.mjs';
import '../../supabase/functions/create-order/index.ts';

const handler = (globalThis as any).__lastHandler as (r: Request) => Promise<Response>;
const env = (globalThis as any).__denoEnv as Map<string, string>;

const COMPRADOR = { id: 'comprador-1', email: 'comprador@exemplo.invalid' };
const ENDERECO = { name: 'Comprador Teste', street: 'Rua Teste, 10', city: 'Porto Alegre', state: 'RS', zip: '90000-000' };

function pedir(body: unknown, auth = 'Bearer token-usuario') {
  return handler(new Request('https://x.supabase.co/functions/v1/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: auth, Origin: 'https://gimmegolf.com.br' },
    body: JSON.stringify(body),
  }));
}

type Cenario = {
  produto?: Record<string, unknown> | null;
  pendentesNaUltimaHora?: number;
  feeRate?: string | null;
  reservaFunciona?: boolean;
};

function montar(c: Cenario = {}) {
  const produto = c.produto === undefined
    ? { id: 't001', seller_id: 'vendedor-1', status: 'ativo', price: 1850, data: { brand: 'TaylorMade', model: 'Stealth 2' }, stock_reserved: false, reserved_until: null }
    : c.produto;
  return resetSb({
    user: COMPRADOR,
    resolve(op: any) {
      if (op.table === 'products' && op.action === 'select') return produto ? { data: produto } : { data: null, error: { message: 'not found' } };
      if (op.table === 'payment_intents' && op.action === 'select') return { count: c.pendentesNaUltimaHora ?? 0 };
      if (op.table === 'settings') {
        const key = op.filters.find((f: any[]) => f[0] === 'eq' && f[1] === 'key')?.[2];
        if (key === 'fee_rate') return { data: c.feeRate === null ? null : { value: c.feeRate ?? '0.10' } };
        if (key === 'protection_hours') return { data: { value: '48' } };
        return { data: null };
      }
      if (op.table === 'products' && op.action === 'update') return { data: c.reservaFunciona === false ? [] : [{ id: 't001' }] };
      if (op.table === 'profiles') return { data: { name: 'Comprador Teste', email: COMPRADOR.email } };
      if (op.table === 'payment_intents' && op.action === 'insert') return { data: { id: 'intent-1', ...op.payload } };
      return { data: null };
    },
  });
}

beforeEach(() => {
  env.clear();
  env.set('SUPABASE_URL', 'https://fake.supabase.co');
  env.set('SUPABASE_ANON_KEY', 'anon');
  env.set('SUPABASE_SERVICE_ROLE_KEY', 'service');
});

describe('create-order', () => {
  test('sem login: 401 e nada é gravado', async () => {
    const sb = montar();
    sb.user = null;
    const r = await pedir({ productId: 't001', shippingCode: 'padrao', address: ENDERECO });
    assert.equal(r.status, 401);
    assert.equal(sb.log.filter((o: any) => o.action !== 'select' && o.action !== 'getUser').length, 0);
  });

  test('entrada inválida: 400 com a mensagem do campo', async () => {
    montar();
    assert.equal((await pedir({ productId: '../x', shippingCode: 'padrao', address: ENDERECO })).status, 400);
    assert.equal((await pedir({ productId: 't001', shippingCode: 'gratis', address: ENDERECO })).status, 400);
    const r = await pedir({ productId: 't001', shippingCode: 'padrao', address: { ...ENDERECO, state: 'ZZ' } });
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /Estado/);
  });

  test('produto inexistente: 404; produto não ativo: 409', async () => {
    montar({ produto: null });
    assert.equal((await pedir({ productId: 't001', shippingCode: 'padrao', address: ENDERECO })).status, 404);
    montar({ produto: { id: 't001', seller_id: 'v', status: 'vendido', price: 10, data: {} } });
    assert.equal((await pedir({ productId: 't001', shippingCode: 'padrao', address: ENDERECO })).status, 409);
  });

  test('não deixa comprar o próprio anúncio', async () => {
    montar({ produto: { id: 't001', seller_id: COMPRADOR.id, status: 'ativo', price: 10, data: {} } });
    const r = await pedir({ productId: 't001', shippingCode: 'padrao', address: ENDERECO });
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /próprio anúncio/);
  });

  test('item reservado por outra pessoa: 409', async () => {
    montar({ produto: { id: 't001', seller_id: 'v', status: 'ativo', price: 10, data: {}, stock_reserved: true, reserved_until: new Date(Date.now() + 600_000).toISOString() } });
    assert.equal((await pedir({ productId: 't001', shippingCode: 'padrao', address: ENDERECO })).status, 409);
  });

  test('reserva vencida não bloqueia a compra', async () => {
    montar({ produto: { id: 't001', seller_id: 'v', status: 'ativo', price: 10, data: {}, stock_reserved: true, reserved_until: new Date(Date.now() - 600_000).toISOString() } });
    assert.equal((await pedir({ productId: 't001', shippingCode: 'padrao', address: ENDERECO })).status, 200);
  });

  test('limite anti-abuso: 5 checkouts pendentes na última hora dá 429', async () => {
    montar({ pendentesNaUltimaHora: 5 });
    assert.equal((await pedir({ productId: 't001', shippingCode: 'padrao', address: ENDERECO })).status, 429);
  });

  test('corrida na reserva (outra pessoa reservou antes): 409', async () => {
    montar({ reservaFunciona: false });
    assert.equal((await pedir({ productId: 't001', shippingCode: 'padrao', address: ENDERECO })).status, 409);
  });

  test('sucesso: valores calculados no servidor, em centavos', async () => {
    const sb = montar({ feeRate: '0.10' });
    const r = await pedir({ productId: 't001', shippingCode: 'expresso', address: ENDERECO });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://gimmegolf.com.br');
    const body = await r.json();
    assert.equal(body.amountCents, 185000 + 3200);
    assert.equal(body.shipping.priceCents, 3200);
    assert.match(body.pixCode, /BR\.GOV\.BCB\.PIX/);

    const intent = sb.log.find((o: any) => o.table === 'payment_intents' && o.action === 'insert').payload;
    assert.equal(intent.buyer_id, COMPRADOR.id);
    assert.equal(intent.seller_id, 'vendedor-1');
    assert.equal(intent.amount_cents, 185000);
    assert.equal(intent.freight_cents, 3200);
    assert.equal(intent.fee_cents, 18500);              // 10% só sobre o preço
    assert.equal(intent.payout_cents, 185000 + 3200 - 18500);
    assert.equal(intent.provider, 'fake');
    assert.equal(intent.status, 'pending');
    // Endereço validado fica no intent; o pedido só nasce depois do pagamento.
    assert.deepEqual(intent.shipping.address, { ...ENDERECO, zip: '90000000' });
    assert.equal(intent.shipping.code, 'expresso');
    assert.equal(sb.log.filter((o: any) => o.table === 'orders').length, 0, 'create-order não cria pedido');

    // A reserva é condicional (só se ainda ativo e sem reserva válida).
    const reserva = sb.log.find((o: any) => o.table === 'products' && o.action === 'update');
    assert.ok(reserva.filters.some((f: any[]) => f[0] === 'eq' && f[1] === 'status' && f[2] === 'ativo'));
    assert.ok(reserva.filters.some((f: any[]) => f[0] === 'or'));
    assert.equal(reserva.payload.stock_reserved, true);
    // Operações privilegiadas usam a service role; a identidade vem do token do usuário.
    assert.equal(reserva.key, 'service');
    const auth = sb.log.find((o: any) => o.action === 'getUser');
    assert.equal(auth.authHeader, 'Bearer token-usuario');
  });

  test('preço quebrado arredonda para centavos', async () => {
    const sb = montar({ produto: { id: 't001', seller_id: 'v', status: 'ativo', price: 99.995, data: {} }, feeRate: '0.125' });
    assert.equal((await pedir({ productId: 't001', shippingCode: 'padrao', address: ENDERECO })).status, 200);
    const intent = sb.log.find((o: any) => o.table === 'payment_intents' && o.action === 'insert').payload;
    assert.ok(Number.isInteger(intent.amount_cents));
    assert.ok(Number.isInteger(intent.fee_cents));
  });

  test('preflight OPTIONS responde sem tocar no banco', async () => {
    const sb = montar();
    const r = await handler(new Request('https://x/functions/v1/create-order', { method: 'OPTIONS', headers: { Origin: 'https://gimmegolf.com.br' } }));
    assert.equal(r.status, 200);
    assert.equal(sb.log.length, 0);
  });
});

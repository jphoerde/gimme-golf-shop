// Pedido só nasce no servidor, a partir de um pagamento confirmado
// (supabase/functions/_shared/orders.ts). Supabase falso, sem rede.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore módulo JS de apoio
import { createClient, resetSb } from './support/fake-supabase.mjs';
import { createOrderFromPaidIntent, newOrderId } from '../../supabase/functions/_shared/orders.ts';

const ENDERECO = { name: 'Comprador Teste', street: 'Rua Teste, 10', city: 'Porto Alegre', state: 'RS', zip: '90000000' };

function intentPago(over: Record<string, unknown> = {}) {
  return {
    id: 'intent-1', order_id: null, product_id: 't001', buyer_id: 'comprador-1', seller_id: 'vendedor-1',
    amount_cents: 185000, freight_cents: 3200, fee_rate: 0.1, status: 'paid',
    shipping: { address: ENDERECO, code: 'padrao', label: 'Padrão' },
    ...over,
  };
}

type Cenario = {
  intent?: Record<string, unknown> | null;
  claimFunciona?: boolean;
  orderIdDoOutro?: string | null;
  erroAoGravarPedido?: boolean;
  vendedor?: Record<string, unknown> | null;
};

function montar(c: Cenario = {}) {
  const intent = c.intent === undefined ? intentPago() : c.intent;
  let leituras = 0;
  const sb = resetSb({
    resolve(op: any) {
      if (op.table === 'payment_intents' && op.action === 'select') {
        leituras++;
        if (leituras > 1) return { data: { order_id: c.orderIdDoOutro ?? null } };
        return intent ? { data: intent } : { data: null, error: { message: 'not found' } };
      }
      if (op.table === 'payment_intents' && op.action === 'update') {
        if (op.payload.order_id === null) return { data: null };
        return { data: c.claimFunciona === false ? [] : [{ id: 'intent-1' }] };
      }
      if (op.table === 'profiles') return { data: c.vendedor === undefined ? { city: 'São Paulo', state: 'SP' } : c.vendedor };
      if (op.table === 'orders' && op.action === 'insert') return c.erroAoGravarPedido ? { error: { message: 'falhou' } } : { data: null };
      return { data: null };
    },
  });
  return sb;
}

const admin = () => createClient('https://fake.supabase.co', 'service');
const escritas = (sb: any, tabela: string) => sb.log.filter((o: any) => o.table === tabela && o.action !== 'select');

describe('createOrderFromPaidIntent', () => {
  test('pagamento não encontrado: 404 e nada é gravado', async () => {
    const sb = montar({ intent: null });
    const r = await createOrderFromPaidIntent(admin(), 'intent-x');
    assert.deepEqual(r, { ok: false, status: 404, error: 'Pagamento não encontrado' });
    assert.equal(sb.log.filter((o: any) => o.action !== 'select').length, 0);
  });

  for (const status of ['pending', 'failed', 'expired', 'refunded']) {
    test(`pagamento ${status}: nenhum pedido é criado`, async () => {
      const sb = montar({ intent: intentPago({ status }) });
      const r = await createOrderFromPaidIntent(admin(), 'intent-1');
      assert.equal(r.ok, false);
      assert.equal((r as any).status, 409);
      assert.equal(escritas(sb, 'orders').length, 0);
      assert.equal(escritas(sb, 'products').length, 0);
    });
  }

  test('pagamento confirmado: cria um pedido com valores e endereço do servidor', async () => {
    const sb = montar();
    const r = await createOrderFromPaidIntent(admin(), 'intent-1', { now: new Date('2026-12-24T12:00:00Z') });
    assert.equal(r.ok, true);
    assert.equal((r as any).created, true);
    const orderId = (r as any).orderId;
    assert.match(orderId, /^PED-\d{10}$/);

    // Reivindicação condicional: só um intent pago e ainda sem pedido.
    const claim = sb.log.find((o: any) => o.table === 'payment_intents' && o.action === 'update');
    assert.equal(claim.payload.order_id, orderId);
    assert.ok(claim.filters.some((f: any[]) => f[0] === 'eq' && f[1] === 'status' && f[2] === 'paid'));
    assert.ok(claim.filters.some((f: any[]) => f[0] === 'is' && f[1] === 'order_id' && f[2] === null));

    const inserts = escritas(sb, 'orders');
    assert.equal(inserts.length, 1);
    const row = inserts[0].payload;
    assert.equal(inserts[0].key, 'service');
    assert.deepEqual(
      { id: row.id, product_id: row.product_id, buyer_id: row.buyer_id, seller_id: row.seller_id },
      { id: orderId, product_id: 't001', buyer_id: 'comprador-1', seller_id: 'vendedor-1' },
    );
    assert.equal(row.data.price, 1850);
    assert.equal(row.data.freight, 32);
    assert.equal(row.data.feeRate, 0.1);
    assert.equal(row.data.orderStatus, 'aguardando_envio');
    assert.equal(row.data.addressStreet, 'Rua Teste, 10');
    assert.equal(row.data.addressCity, 'Porto Alegre');
    assert.equal(row.data.intentId, 'intent-1');
    assert.equal(row.data.date, '2026-12-24');
    assert.equal(row.data.deliveryMethod, 'correios');   // cidades diferentes
    assert.equal(row.data.localEligible, false);

    // O produto vira vendido junto, e a reserva é liberada.
    const prod = escritas(sb, 'products')[0];
    assert.equal(prod.payload.status, 'vendido');
    assert.equal(prod.payload.stock_reserved, false);
    assert.ok(prod.filters.some((f: any[]) => f[0] === 'eq' && f[1] === 'id' && f[2] === 't001'));

    const ev = escritas(sb, 'order_events')[0];
    assert.equal(ev.payload.type, 'payment.confirmed');
    assert.equal(ev.payload.payload.amount_cents, 188200);
  });

  test('comprador e vendedor na mesma cidade: entrega local fica como opção', async () => {
    const sb = montar({ vendedor: { city: 'porto alegre', state: 'RS' } });
    await createOrderFromPaidIntent(admin(), 'intent-1');
    const row = escritas(sb, 'orders')[0].payload;
    assert.equal(row.data.localEligible, true);
    assert.equal(row.data.deliveryMethod, null);
  });

  test('webhook repetido: devolve o mesmo pedido e não cria outro', async () => {
    const sb = montar({ intent: intentPago({ order_id: 'PED-0000012345' }) });
    const r = await createOrderFromPaidIntent(admin(), 'intent-1');
    assert.deepEqual(r, { ok: true, orderId: 'PED-0000012345', created: false });
    assert.equal(sb.log.filter((o: any) => o.action !== 'select').length, 0);
  });

  test('duas confirmações ao mesmo tempo: quem perde a corrida não cria pedido', async () => {
    const sb = montar({ claimFunciona: false, orderIdDoOutro: 'PED-1111122222' });
    const r = await createOrderFromPaidIntent(admin(), 'intent-1');
    assert.deepEqual(r, { ok: true, orderId: 'PED-1111122222', created: false });
    assert.equal(escritas(sb, 'orders').length, 0);
    assert.equal(escritas(sb, 'products').length, 0);
  });

  test('falha ao gravar o pedido: desfaz a reivindicação para o próximo webhook', async () => {
    const sb = montar({ erroAoGravarPedido: true });
    await assert.rejects(() => createOrderFromPaidIntent(admin(), 'intent-1'));
    const updates = sb.log.filter((o: any) => o.table === 'payment_intents' && o.action === 'update');
    assert.equal(updates.length, 2);
    assert.equal(updates[1].payload.order_id, null);
    assert.equal(escritas(sb, 'products').length, 0);
  });

  test('ids de pedido usam fonte criptográfica e não se repetem', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => newOrderId()));
    assert.equal(ids.size, 2000);
    for (const id of ids) assert.match(id, /^PED-\d{10}$/);
  });
});

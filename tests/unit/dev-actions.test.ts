// Painel /dev (dev-actions): desligado em produção, só admin, e a confirmação
// de pagamento simulada usa o mesmo caminho do webhook real (_shared/orders.ts).
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore módulo JS de apoio
import { resetSb } from './support/fake-supabase.mjs';
import '../../supabase/functions/dev-actions/index.ts';

const handler = (globalThis as any).__lastHandler as (r: Request) => Promise<Response>;
const env = (globalThis as any).__denoEnv as Map<string, string>;

const ADMIN = { id: 'admin-1', email: 'admin@exemplo.invalid' };

function chamar(action: string, payload: Record<string, unknown>) {
  return handler(new Request('https://x.supabase.co/functions/v1/dev-actions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token', Origin: 'https://gimmegolf.com.br' },
    body: JSON.stringify({ action, payload }),
  }));
}

function montar(c: { papel?: string; statusIntent?: string; viraPago?: boolean } = {}) {
  let leituraIntent = 0;
  return resetSb({
    user: ADMIN,
    resolve(op: any) {
      if (op.table === 'profiles' && op.columns === 'role') return { data: { role: c.papel ?? 'admin' } };
      if (op.table === 'profiles') return { data: { city: 'São Paulo', state: 'SP' } };
      if (op.table === 'payment_intents' && op.action === 'update' && op.payload.status === 'paid') {
        return { data: c.viraPago === false ? [] : [{ id: 'intent-1' }] };
      }
      if (op.table === 'payment_intents' && op.action === 'select') {
        leituraIntent++;
        if (c.viraPago === false) return { data: { status: c.statusIntent ?? 'failed' } };
        return { data: {
          id: 'intent-1', order_id: null, product_id: 't001', buyer_id: 'comprador-1', seller_id: 'vendedor-1',
          amount_cents: 10000, freight_cents: 3200, fee_rate: 0.1, status: 'paid',
          shipping: { address: { name: 'X', street: 'Rua Y, 1', city: 'Porto Alegre', state: 'RS', zip: '90000000' } },
        } };
      }
      if (op.table === 'payment_intents' && op.action === 'update') return { data: [{ id: 'intent-1' }] };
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

describe('dev-actions', () => {
  test('com APP_ENV=production responde 403 sem tocar no banco', async () => {
    env.set('APP_ENV', 'production');
    const sb = montar();
    assert.equal((await chamar('payment.confirm', { intentId: 'intent-1' })).status, 403);
    assert.equal(sb.log.length, 0);
  });

  test('usuário que não é admin: 403 e nenhum pedido', async () => {
    const sb = montar({ papel: 'user' });
    assert.equal((await chamar('payment.confirm', { intentId: 'intent-1' })).status, 403);
    assert.equal(sb.log.filter((o: any) => o.table === 'orders').length, 0);
  });

  test('confirmar pagamento simulado cria o pedido pelo caminho do servidor', async () => {
    const sb = montar();
    const r = await chamar('payment.confirm', { intentId: 'intent-1' });
    assert.equal(r.status, 200);
    const { orderId } = await r.json();
    assert.match(orderId, /^PED-\d{10}$/);
    const pago = sb.log.find((o: any) => o.table === 'payment_intents' && o.action === 'update' && o.payload.status === 'paid');
    assert.ok(pago.filters.some((f: any[]) => f[0] === 'eq' && f[1] === 'status' && f[2] === 'pending'), 'só intent pendente vira pago');
    const pedidos = sb.log.filter((o: any) => o.table === 'orders' && o.action !== 'select');
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0].action, 'insert');
    assert.equal(pedidos[0].payload.data.addressStreet, 'Rua Y, 1');
  });

  test('intent que falhou ou expirou não vira pedido', async () => {
    const sb = montar({ viraPago: false, statusIntent: 'expired' });
    const r = await chamar('payment.confirm', { intentId: 'intent-1' });
    assert.equal(r.status, 409);
    assert.equal(sb.log.filter((o: any) => o.table === 'orders').length, 0);
  });
});

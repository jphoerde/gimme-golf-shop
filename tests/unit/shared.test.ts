// Validações, CORS e provedores compartilhados das Edge Functions.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  corsHeaders, handleOptions, validateProductId, validateCep, validateShippingCode,
  validateAddress, sanitize, isServiceRoleRequest,
} from '../../supabase/functions/_shared/cors.ts';
import { getPaymentProvider, getShippingProvider, assertProductionProviders } from '../../supabase/functions/_shared/providers.ts';
import { FakePaymentProvider } from '../../supabase/functions/_shared/payment-fake.ts';
import { FakeShippingProvider } from '../../supabase/functions/_shared/shipping-fake.ts';
import { ProviderError } from '../../supabase/functions/_shared/types.ts';

const env = (globalThis as any).__denoEnv as Map<string, string>;
const req = (headers: Record<string, string> = {}, method = 'POST') => new Request('https://x.supabase.co/functions/v1/f', { method, headers });

beforeEach(() => env.clear());

describe('CORS', () => {
  test('ecoa só origens permitidas', () => {
    assert.equal(corsHeaders(req({ Origin: 'https://gimmegolf.com.br' }))['Access-Control-Allow-Origin'], 'https://gimmegolf.com.br');
    assert.equal(corsHeaders(req({ Origin: 'http://localhost:9999' }))['Access-Control-Allow-Origin'], 'http://localhost:9999');
    assert.equal(corsHeaders(req({ Origin: 'https://evil.example' }))['Access-Control-Allow-Origin'], 'https://gimmegolf.com.br');
    assert.equal(corsHeaders(req())['Access-Control-Allow-Origin'], 'https://gimmegolf.com.br');
    assert.notEqual(corsHeaders(req({ Origin: '*' }))['Access-Control-Allow-Origin'], '*');
    assert.equal(corsHeaders(req())['Vary'], 'Origin');
  });

  test('responde preflight OPTIONS e ignora outros métodos', () => {
    assert.ok(handleOptions(req({}, 'OPTIONS')) instanceof Response);
    assert.equal(handleOptions(req({}, 'POST')), null);
  });
});

describe('validação de entrada', () => {
  test('productId', () => {
    assert.equal(validateProductId('t001'), 't001');
    for (const bad of ['', 'a b', '../x', "1' or 1=1", 'x'.repeat(51), 123, null]) {
      assert.throws(() => validateProductId(bad), /productId inválido/, String(bad));
    }
  });

  test('CEP aceita com ou sem traço e exige 8 dígitos', () => {
    assert.equal(validateCep('90020-000'), '90020000');
    assert.equal(validateCep('90020000'), '90020000');
    assert.throws(() => validateCep('9002-000'));
    assert.throws(() => validateCep(90020000));
  });

  test('código de frete só da lista permitida', () => {
    assert.equal(validateShippingCode('padrao'), 'padrao');
    assert.equal(validateShippingCode('expresso'), 'expresso');
    assert.throws(() => validateShippingCode('gratis'));
    assert.throws(() => validateShippingCode(undefined));
  });

  test('endereço: valida campos, UF e corta tamanho', () => {
    const ok = validateAddress({ name: '  Ana  ', street: 'Rua A, 1', city: 'Porto Alegre', state: 'RS', zip: '90000-000' });
    assert.deepEqual(ok, { name: 'Ana', street: 'Rua A, 1', city: 'Porto Alegre', state: 'RS', zip: '90000000' });
    assert.equal(validateAddress({ name: 'A'.repeat(300), street: 'Rua', city: 'POA', state: 'RS', zip: '90000000' }).name.length, 100);
    assert.throws(() => validateAddress(null), /Endereço inválido/);
    assert.throws(() => validateAddress({ name: 'Ana', street: 'Rua A', city: 'POA', state: 'XX', zip: '90000000' }), /Estado/);
    assert.throws(() => validateAddress({ name: 'A', street: 'Rua A', city: 'POA', state: 'RS', zip: '90000000' }), /Nome/);
    assert.throws(() => validateAddress({ name: 'Ana', street: 'Ru', city: 'POA', state: 'RS', zip: '90000000' }), /Rua/);
  });

  test('sanitize remove caracteres de controle e limita tamanho', () => {
    assert.equal(sanitize('  oi\u0000\u0007 tudo  '), 'oi tudo');
    assert.equal(sanitize('abcdef', 3), 'abc');
    assert.equal(sanitize(42), '');
  });
});

describe('funções internas exigem a service role key', () => {
  test('aceita só a chave exata', () => {
    env.set('SUPABASE_SERVICE_ROLE_KEY', 'chave-secreta-de-teste');
    assert.equal(isServiceRoleRequest(req({ Authorization: 'Bearer chave-secreta-de-teste' })), true);
    assert.equal(isServiceRoleRequest(req({ Authorization: 'bearer chave-secreta-de-teste' })), true);
    assert.equal(isServiceRoleRequest(req({ Authorization: 'Bearer chave-secreta-de-test' })), false);
    assert.equal(isServiceRoleRequest(req({ Authorization: 'Bearer chave-anon' })), false);
    assert.equal(isServiceRoleRequest(req()), false);
  });

  test('sem chave configurada nada passa (nem token vazio)', () => {
    assert.equal(isServiceRoleRequest(req({ Authorization: 'Bearer ' })), false);
    assert.equal(isServiceRoleRequest(req({ Authorization: 'Bearer qualquer' })), false);
  });
});

describe('provedores', () => {
  test('padrão é fake; provedor não implementado dá erro claro', () => {
    assert.ok(getPaymentProvider() instanceof FakePaymentProvider);
    assert.ok(getShippingProvider() instanceof FakeShippingProvider);
    env.set('PAYMENTS_PROVIDER', 'stripe');
    assert.throws(() => getPaymentProvider(), /não implementado/);
    env.set('SHIPPING_PROVIDER', 'correios');
    assert.throws(() => getShippingProvider(), /não implementado/);
  });

  test('produção recusa pagamento fake', () => {
    env.set('APP_ENV', 'production');
    assert.throws(() => assertProductionProviders(), /não é permitido em produção/);
    env.set('APP_ENV', 'development');
    assert.doesNotThrow(() => assertProductionProviders());
  });

  test('pagamento fake: cobrança pendente com PIX e sem dinheiro real', async () => {
    const p = new FakePaymentProvider();
    const c = await p.createCharge({ orderId: 'o1', buyerEmail: 'a@b.c', buyerName: 'A', amountCents: 12345, freightCents: 0, feeCents: 0, payoutCents: 0, sellerId: 's', description: 'x', expiresInMinutes: 15 });
    assert.equal(c.status, 'pending');
    assert.match(c.id, /^fake_/);
    assert.match(c.pixCode!, /0000012345/);
    const exp = new Date(c.expiresAt!).getTime() - Date.now();
    assert.ok(exp > 14 * 60_000 && exp <= 15 * 60_000);
  });

  test('pagamento fake: webhook só com assinatura fake', () => {
    const p = new FakePaymentProvider();
    assert.doesNotThrow(() => p.verifyWebhook('{}', 'fake-sig'));
    assert.throws(() => p.verifyWebhook('{}', 'assinatura-real'), (e: unknown) => e instanceof ProviderError && (e as ProviderError).code === 'INVALID_SIGNATURE');
  });

  test('frete fake: tabela padrão e etiqueta com código FAKE', async () => {
    const s = new FakeShippingProvider();
    const opts = await s.quote({ originCep: '1', destinationCep: '2', weightG: 1, lengthCm: 1, widthCm: 1, heightCm: 1 });
    assert.deepEqual(opts.map((o) => [o.code, o.priceCents]), [['padrao', 1800], ['expresso', 3200]]);
    const label = await s.createLabel('ped-123abc', {} as any);
    assert.match(label.trackingCode, /^FAKEPED123ABBR$/);
  });
});
